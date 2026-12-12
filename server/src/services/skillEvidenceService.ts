import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import type {
  AssessmentAttempt,
  CareerProfileData,
  ConsolidatedSkillOverview,
  LearningRoadmap,
  MockInterviewSession,
  SkillEvidenceRecord,
  SkillEvidenceType,
  SkillVerificationLevel,
} from '../types/index.js';
import { getCareerProfile } from './profileService.js';
import {
  KNOWN_TECH_SKILLS,
  mapAssessmentCategoryToSkills,
  normalizeSkillKey,
} from './skillNormalization.js';

interface DerivedEvidence {
  normalizedSkill: string;
  displayName: string;
  evidenceType: SkillEvidenceType;
  sourceModule: string;
  sourceRecordId: string;
  evidenceDetails: string;
  numericScore: number | null;
  verificationLevel: SkillVerificationLevel;
  observedAt: string;
}

const KNOWN_SKILL_MATCHERS = KNOWN_TECH_SKILLS.map((label) => {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return {
    label,
    key: normalizeSkillKey(label),
    regex: new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i'),
  };
});

function extractMentionedSkills(text: string): Array<{ key: string; display: string }> {
  if (!text.trim()) return [];
  const found: Array<{ key: string; display: string }> = [];
  const seen = new Set<string>();
  for (const matcher of KNOWN_SKILL_MATCHERS) {
    if (matcher.regex.test(text) && !seen.has(matcher.key)) {
      seen.add(matcher.key);
      found.push({ key: matcher.key, display: matcher.label });
    }
  }
  return found;
}

function collectEvidenceFromAuthoritativeSources(userId: string): DerivedEvidence[] {
  const db = getDb();
  const profile = getCareerProfile(userId);
  const items = new Map<string, DerivedEvidence>();

  const put = (item: DerivedEvidence) => {
    if (!item.normalizedSkill) return;
    const compositeKey = `${item.normalizedSkill}::${item.evidenceType}::${item.sourceModule}::${item.sourceRecordId}`;
    if (!items.has(compositeKey)) {
      items.set(compositeKey, item);
    }
  };

  // 1. Career Profile claimed skills
  const skillBuckets: Array<[string, string[]]> = [
    ['Languages', profile.skills.languages],
    ['Frameworks & Tools', profile.skills.frameworks],
    ['Databases', profile.skills.databases],
    ['Analytical Tools', profile.skills.analyticalTools],
    ['Technical', profile.skills.technical],
    ['Soft Skills', profile.skills.soft],
  ];

  for (const [bucketLabel, list] of skillBuckets) {
    for (const rawSkill of list) {
      const display = rawSkill.trim();
      const norm = normalizeSkillKey(display);
      if (!norm) continue;
      put({
        normalizedSkill: norm,
        displayName: display,
        evidenceType: 'claimed',
        sourceModule: 'career_profile',
        sourceRecordId: userId,
        evidenceDetails: `Listed in Career Profile (${bucketLabel})`,
        numericScore: null,
        verificationLevel: 'claimed_only',
        observedAt: profile.updatedAt,
      });
    }
  }

  // 2. Active resume extraction skills (claimed from resume)
  const activeResume = db
    .prepare(
      `SELECT r.id, r.original_filename, r.upload_date, re.extracted_json
       FROM resumes r
       JOIN resume_extractions re ON re.resume_id = r.id
       WHERE r.user_id = ? AND r.is_active = 1
       ORDER BY r.upload_date DESC
       LIMIT 1`
    )
    .get(userId) as
    | { id: string; original_filename: string; upload_date: string; extracted_json: string }
    | undefined;

  if (activeResume) {
    try {
      const parsed = JSON.parse(activeResume.extracted_json) as { profile?: CareerProfileData };
      const rs = parsed.profile?.skills;
      if (rs) {
        const extractedList = [
          ...(rs.languages ?? []),
          ...(rs.frameworks ?? []),
          ...(rs.databases ?? []),
          ...(rs.analyticalTools ?? []),
          ...(rs.technical ?? []),
          ...(rs.soft ?? []),
        ];
        for (const rawSkill of extractedList) {
          const display = rawSkill.trim();
          const norm = normalizeSkillKey(display);
          if (!norm) continue;
          put({
            normalizedSkill: norm,
            displayName: display,
            evidenceType: 'claimed',
            sourceModule: 'resume_extraction',
            sourceRecordId: activeResume.id,
            evidenceDetails: `Extracted from uploaded resume "${activeResume.original_filename}"`,
            numericScore: null,
            verificationLevel: 'claimed_only',
            observedAt: activeResume.upload_date,
          });
        }
      }
    } catch {
      // Malformed legacy extraction JSON ignored safely
    }
  }

  // 3. Project & Work Experience evidence
  for (const proj of profile.projects) {
    const projectSkills = new Map<string, string>();
    for (const t of proj.technologies) {
      const display = t.trim();
      const norm = normalizeSkillKey(display);
      if (norm) projectSkills.set(norm, display);
    }
    const textMentioned = extractMentionedSkills(
      `${proj.title} ${proj.description} ${proj.contributions.join(' ')}`
    );
    for (const m of textMentioned) {
      if (!projectSkills.has(m.key)) projectSkills.set(m.key, m.display);
    }

    for (const [norm, display] of projectSkills.entries()) {
      put({
        normalizedSkill: norm,
        displayName: display,
        evidenceType: 'project_evidenced',
        sourceModule: 'projects',
        sourceRecordId: proj.id || `project-${proj.title}`,
        evidenceDetails: `Applied in project "${proj.title}"`,
        numericScore: null,
        verificationLevel: 'practical_evidence',
        observedAt: profile.updatedAt,
      });
    }
  }

  for (const exp of profile.workExperience) {
    const mentioned = extractMentionedSkills(
      `${exp.jobTitle} ${exp.responsibilities.join(' ')} ${exp.achievements.join(' ')}`
    );
    for (const m of mentioned) {
      put({
        normalizedSkill: m.key,
        displayName: m.display,
        evidenceType: 'project_evidenced',
        sourceModule: 'work_experience',
        sourceRecordId: exp.id || `exp-${exp.company}-${exp.jobTitle}`,
        evidenceDetails: `Applied in work experience (${exp.jobTitle || 'Role'}${exp.company ? ` at ${exp.company}` : ''})`,
        numericScore: null,
        verificationLevel: 'practical_evidence',
        observedAt: profile.updatedAt,
      });
    }
  }

  // 4. Online assessment attempts (topic-granular + category fallback)
  const attemptRows = db
    .prepare('SELECT * FROM assessment_attempts WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId) as Array<Record<string, unknown>>;

  for (const row of attemptRows) {
    const attempt: AssessmentAttempt = {
      id: String(row.id),
      userId: String(row.user_id),
      category: String(row.category) as AssessmentAttempt['category'],
      difficulty: String(row.difficulty) as AssessmentAttempt['difficulty'],
      totalQuestions: Number(row.total_questions),
      correctCount: Number(row.correct_count),
      accuracy: Number(row.accuracy),
      timeTakenSeconds: Number(row.time_taken_seconds),
      questions: JSON.parse(String(row.questions_json || '[]')),
      answers: JSON.parse(String(row.answers_json || '[]')),
      weakTopics: JSON.parse(String(row.weak_topics_json || '[]')),
      recommendations: JSON.parse(String(row.recommendations_json || '[]')),
      createdAt: String(row.created_at),
    };

    const topicStats = new Map<string, { display: string; correct: number; total: number }>();
    attempt.questions.forEach((q, idx) => {
      const topicDisplay = (q.topic || '').trim();
      const topicNorm = normalizeSkillKey(topicDisplay);
      if (!topicNorm) return;
      const entry = topicStats.get(topicNorm) ?? { display: topicDisplay, correct: 0, total: 0 };
      entry.total += 1;
      if ((attempt.answers[idx] ?? -1) === q.correctIndex) {
        entry.correct += 1;
      }
      topicStats.set(topicNorm, entry);
    });

    const weakTopicNorms = new Set(attempt.weakTopics.map((t) => normalizeSkillKey(t)));
    for (const [norm, stat] of topicStats.entries()) {
      const topicAcc = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : attempt.accuracy;
      const verified = topicAcc >= 70 && !weakTopicNorms.has(norm);
      put({
        normalizedSkill: norm,
        displayName: stat.display,
        evidenceType: 'assessed',
        sourceModule: 'assessment_attempts',
        sourceRecordId: attempt.id,
        evidenceDetails: `${topicAcc}% (${stat.correct}/${stat.total}) on "${stat.display}" (${attempt.category})`,
        numericScore: topicAcc,
        verificationLevel: verified ? 'assessment_verified' : 'assessment_needs_review',
        observedAt: attempt.createdAt,
      });
    }

    // Category-level canonical skills if not already captured by an exact topic key
    const catSkills = mapAssessmentCategoryToSkills(attempt.category);
    for (const cs of catSkills) {
      if (!topicStats.has(cs.key)) {
        const verified = attempt.accuracy >= 70 && !weakTopicNorms.has(cs.key);
        put({
          normalizedSkill: cs.key,
          displayName: cs.display,
          evidenceType: 'assessed',
          sourceModule: 'assessment_attempts',
          sourceRecordId: attempt.id,
          evidenceDetails: `${attempt.accuracy}% (${attempt.correctCount}/${attempt.totalQuestions}) on ${attempt.category}`,
          numericScore: attempt.accuracy,
          verificationLevel: verified ? 'assessment_verified' : 'assessment_needs_review',
          observedAt: attempt.createdAt,
        });
      }
    }
  }

  // 5. Mock interviews & standalone interview practice evaluations
  const mockRows = db
    .prepare("SELECT * FROM mock_interviews WHERE user_id = ? AND status = 'completed'")
    .all(userId) as Array<Record<string, unknown>>;

  for (const row of mockRows) {
    const mock: MockInterviewSession = {
      id: String(row.id),
      userId: String(row.user_id),
      targetJobId: row.target_job_id ? String(row.target_job_id) : null,
      roleTitle: String(row.role_title),
      categories: JSON.parse(String(row.categories_json || '[]')),
      timeLimitMinutes: row.time_limit_minutes !== null ? Number(row.time_limit_minutes) : null,
      turns: JSON.parse(String(row.turns_json || '[]')),
      summary: row.summary_json ? JSON.parse(String(row.summary_json)) : null,
      status: 'completed',
      createdAt: String(row.created_at),
      completedAt: row.completed_at ? String(row.completed_at) : null,
    };

    const skillTurnScores = new Map<string, { display: string; scores: number[] }>();
    for (const turn of mock.turns) {
      if (!turn.evaluation) continue;
      const mentioned = extractMentionedSkills(`${turn.question} ${turn.userAnswer}`);
      for (const m of mentioned) {
        const cur = skillTurnScores.get(m.key) ?? { display: m.display, scores: [] };
        cur.scores.push(turn.evaluation.overallScore);
        skillTurnScores.set(m.key, cur);
      }
    }

    for (const [norm, data] of skillTurnScores.entries()) {
      const avg = Math.round(data.scores.reduce((a, b) => a + b, 0) / data.scores.length);
      put({
        normalizedSkill: norm,
        displayName: data.display,
        evidenceType: 'interview_observed',
        sourceModule: 'mock_interviews',
        sourceRecordId: mock.id,
        evidenceDetails: `Mock interview (${mock.roleTitle}): avg ${avg}/100 across ${data.scores.length} turn(s)`,
        numericScore: avg,
        verificationLevel: avg >= 65 ? 'interview_observed' : 'interview_needs_review',
        observedAt: mock.completedAt || mock.createdAt,
      });
    }
  }

  const practiceRows = db
    .prepare(
      `SELECT iph.id, iph.user_answer, iph.evaluation_json, iph.created_at, iq.question
       FROM interview_practice_history iph
       JOIN interview_questions iq ON iq.id = iph.question_id
       WHERE iph.user_id = ?`
    )
    .all(userId) as Array<{
    id: string;
    user_answer: string;
    evaluation_json: string;
    created_at: string;
    question: string;
  }>;

  for (const pr of practiceRows) {
    try {
      const evalObj = JSON.parse(pr.evaluation_json) as { overallScore?: number };
      const score = Number(evalObj.overallScore ?? 0);
      const mentioned = extractMentionedSkills(`${pr.question} ${pr.user_answer}`);
      for (const m of mentioned) {
        put({
          normalizedSkill: m.key,
          displayName: m.display,
          evidenceType: 'interview_observed',
          sourceModule: 'interview_practice',
          sourceRecordId: pr.id,
          evidenceDetails: `Interview Q&A practice score: ${score}/100`,
          numericScore: score,
          verificationLevel: score >= 65 ? 'interview_observed' : 'interview_needs_review',
          observedAt: pr.created_at,
        });
      }
    } catch {
      // Ignore malformed practice row
    }
  }

  // 6. Learning completion (explicitly marked learning_in_progress — NOT proficiency proof)
  const roadmapRows = db
    .prepare('SELECT id, title, weeks_json, updated_at FROM learning_roadmaps WHERE user_id = ?')
    .all(userId) as Array<{ id: string; title: string; weeks_json: string; updated_at: string }>;

  for (const rm of roadmapRows) {
    try {
      const weeks = JSON.parse(rm.weeks_json) as LearningRoadmap['weeks'];
      for (const week of weeks) {
        for (const task of week.tasks) {
          if (!task.completed) continue;
          const display = task.skill.trim();
          const norm = normalizeSkillKey(display);
          if (!norm) continue;
          put({
            normalizedSkill: norm,
            displayName: display,
            evidenceType: 'learning_completed',
            sourceModule: 'learning_roadmaps',
            sourceRecordId: `${rm.id}:${task.id}`,
            evidenceDetails: `Completed roadmap task "${task.title}" (learning activity; not proficiency proof)`,
            numericScore: null,
            verificationLevel: 'learning_in_progress',
            observedAt: task.completedAt || rm.updated_at,
          });
        }
      }
    } catch {
      // Ignore malformed roadmap row
    }
  }

  const resourceRows = db
    .prepare(
      'SELECT resource_id, skill, title, provider, updated_at FROM learning_resource_progress WHERE user_id = ? AND completed = 1'
    )
    .all(userId) as Array<{
    resource_id: string;
    skill: string;
    title: string;
    provider: string;
    updated_at: string;
  }>;

  for (const res of resourceRows) {
    const display = res.skill.trim();
    const norm = normalizeSkillKey(display);
    if (!norm) continue;
    put({
      normalizedSkill: norm,
      displayName: display,
      evidenceType: 'learning_completed',
      sourceModule: 'learning_resources',
      sourceRecordId: res.resource_id,
      evidenceDetails: `Completed learning resource "${res.title}" via ${res.provider} (learning activity; not proficiency proof)`,
      numericScore: null,
      verificationLevel: 'learning_in_progress',
      observedAt: res.updated_at,
    });
  }

  return Array.from(items.values());
}

/**
 * Idempotently synchronizes skill_evidence rows from authoritative domain records.
 * Re-running produces identical rows without duplicates and cleans up deleted sources.
 */
export function syncUserSkillEvidence(userId: string): SkillEvidenceRecord[] {
  const db = getDb();
  const desired = collectEvidenceFromAuthoritativeSources(userId);
  const now = new Date().toISOString();
  const desiredKeys = new Set(
    desired.map(
      (d) => `${d.normalizedSkill}::${d.evidenceType}::${d.sourceModule}::${d.sourceRecordId}`
    )
  );

  db.exec('BEGIN IMMEDIATE');
  try {
    const existingRows = db
      .prepare(
        'SELECT id, normalized_skill, evidence_type, source_module, source_record_id FROM skill_evidence WHERE user_id = ?'
      )
      .all(userId) as Array<{
      id: string;
      normalized_skill: string;
      evidence_type: string;
      source_module: string;
      source_record_id: string;
    }>;

    const deleteStmt = db.prepare('DELETE FROM skill_evidence WHERE id = ? AND user_id = ?');
    for (const row of existingRows) {
      const key = `${row.normalized_skill}::${row.evidence_type}::${row.source_module}::${row.source_record_id}`;
      if (!desiredKeys.has(key)) {
        deleteStmt.run(row.id, userId);
      }
    }

    const upsertStmt = db.prepare(
      `INSERT INTO skill_evidence (
        id, user_id, normalized_skill, display_name, evidence_type, source_module, source_record_id,
        evidence_details, numeric_score, verification_level, observed_at, synced_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, normalized_skill, evidence_type, source_module, source_record_id) DO UPDATE SET
        display_name = excluded.display_name,
        evidence_details = excluded.evidence_details,
        numeric_score = excluded.numeric_score,
        verification_level = excluded.verification_level,
        observed_at = excluded.observed_at,
        synced_at = excluded.synced_at`
    );

    for (const item of desired) {
      upsertStmt.run(
        crypto.randomUUID(),
        userId,
        item.normalizedSkill,
        item.displayName,
        item.evidenceType,
        item.sourceModule,
        item.sourceRecordId,
        item.evidenceDetails,
        item.numericScore,
        item.verificationLevel,
        item.observedAt,
        now
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return listUserSkillEvidence(userId);
}

export function listUserSkillEvidence(userId: string): SkillEvidenceRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT * FROM skill_evidence WHERE user_id = ? ORDER BY normalized_skill ASC, observed_at DESC'
    )
    .all(userId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    normalizedSkill: String(r.normalized_skill),
    displayName: String(r.display_name),
    evidenceType: String(r.evidence_type) as SkillEvidenceType,
    sourceModule: String(r.source_module),
    sourceRecordId: String(r.source_record_id),
    evidenceDetails: String(r.evidence_details),
    numericScore: r.numeric_score !== null && r.numeric_score !== undefined ? Number(r.numeric_score) : null,
    verificationLevel: String(r.verification_level) as SkillVerificationLevel,
    observedAt: String(r.observed_at),
    syncedAt: String(r.synced_at),
  }));
}

export function consolidateSkillEvidence(
  records: SkillEvidenceRecord[]
): ConsolidatedSkillOverview[] {
  const grouped = new Map<string, SkillEvidenceRecord[]>();
  for (const r of records) {
    const arr = grouped.get(r.normalizedSkill) ?? [];
    arr.push(r);
    grouped.set(r.normalizedSkill, arr);
  }

  const out: ConsolidatedSkillOverview[] = [];
  for (const [normalizedSkill, items] of grouped.entries()) {
    const sorted = [...items].sort((a, b) => b.observedAt.localeCompare(a.observedAt));
    const claimed = items.some((i) => i.evidenceType === 'claimed');
    const projectEvidenced = items.some((i) => i.evidenceType === 'project_evidenced');
    const assessedItems = sorted.filter((i) => i.evidenceType === 'assessed');
    const assessed = assessedItems.length > 0;
    const interviewObserved = items.some((i) => i.evidenceType === 'interview_observed');
    const learningCompleted = items.some((i) => i.evidenceType === 'learning_completed');

    const latestAssessed = assessedItems[0] ?? null;
    const latestAssessmentAccuracy = latestAssessed?.numericScore ?? null;
    const needsReview = items.some(
      (i) =>
        i.verificationLevel === 'assessment_needs_review' ||
        i.verificationLevel === 'interview_needs_review'
    );

    let highestClassification: ConsolidatedSkillOverview['highestClassification'] = 'claimed_only';
    if (assessed) highestClassification = 'assessed';
    else if (projectEvidenced) highestClassification = 'project_evidenced';
    else if (interviewObserved) highestClassification = 'interview_observed';
    else if (learningCompleted) highestClassification = 'learning_only';

    // Prefer display name from career_profile / projects over assessment slugs
    const preferredDisplay =
      items.find((i) => i.sourceModule === 'career_profile' || i.sourceModule === 'projects')
        ?.displayName ?? sorted[0].displayName;

    out.push({
      normalizedSkill,
      displayName: preferredDisplay,
      claimed,
      projectEvidenced,
      assessed,
      interviewObserved,
      learningCompleted,
      latestAssessmentAccuracy,
      needsReview,
      highestClassification,
      evidenceCount: items.length,
      sources: sorted.map((s) => ({
        evidenceType: s.evidenceType,
        sourceModule: s.sourceModule,
        sourceRecordId: s.sourceRecordId,
        evidenceDetails: s.evidenceDetails,
        numericScore: s.numericScore,
        verificationLevel: s.verificationLevel,
        observedAt: s.observedAt,
      })),
    });
  }

  return out;
}
