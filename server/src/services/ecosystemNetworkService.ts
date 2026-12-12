import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import { getCareerProfile } from './profileService.js';

export function logEcosystemAudit(
  actorUserId: string,
  action: string,
  targetType: string,
  targetId: string,
  detail: string
) {
  const db = getDb();
  db.prepare(
    `INSERT INTO ecosystem_audit_logs (id, actor_user_id, action, target_type, target_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), actorUserId, action, targetType, targetId, detail, new Date().toISOString());
}

export function listAuditLogs(actorUserId: string) {
  const db = getDb();
  return db
    .prepare(
      'SELECT * FROM ecosystem_audit_logs WHERE actor_user_id = ? ORDER BY created_at DESC LIMIT 30'
    )
    .all(actorUserId);
}

// ==========================================
// 1. Career Mentor & Expert Network
// ==========================================

export function registerMentorProfile(
  userId: string,
  input: {
    name: string;
    intro: string;
    industry: string;
    currentRole: string;
    expertise: string[];
    yearsExperience: number;
    topics: string[];
    languages: string[];
    availability: string;
    pricingDisplay?: string;
    profileUrl?: string;
  }
) {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM mentors WHERE user_id = ?').get(userId) as
    | { id: string }
    | undefined;
  const id = existing?.id ?? crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO mentors (
      id, user_id, name, intro, industry, current_role, expertise_json, years_experience,
      topics_json, languages_json, availability, pricing_display, profile_url, verification_status, is_reported, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unverified', 0, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      name = excluded.name,
      intro = excluded.intro,
      industry = excluded.industry,
      current_role = excluded.current_role,
      expertise_json = excluded.expertise_json,
      years_experience = excluded.years_experience,
      topics_json = excluded.topics_json,
      languages_json = excluded.languages_json,
      availability = excluded.availability,
      pricing_display = excluded.pricing_display,
      profile_url = excluded.profile_url`
  ).run(
    id,
    userId,
    input.name.trim(),
    input.intro.trim(),
    input.industry.trim(),
    input.currentRole.trim(),
    JSON.stringify(input.expertise),
    input.yearsExperience,
    JSON.stringify(input.topics),
    JSON.stringify(input.languages),
    input.availability.trim(),
    (input.pricingDisplay ?? 'Free pilot').trim(),
    (input.profileUrl ?? '').trim(),
    now
  );

  return listMentors().find((m) => m.id === id)!;
}

export function listMentors(filters?: { industry?: string; expertise?: string; language?: string }) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM mentors ORDER BY created_at DESC').all() as Array<
    Record<string, unknown>
  >;

  return rows
    .map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name),
      intro: String(r.intro),
      industry: String(r.industry),
      currentRole: String(r.current_role),
      expertise: JSON.parse(String(r.expertise_json)) as string[],
      yearsExperience: Number(r.years_experience),
      topics: JSON.parse(String(r.topics_json)) as string[],
      languages: JSON.parse(String(r.languages_json)) as string[],
      availability: String(r.availability),
      pricingDisplay: String(r.pricing_display),
      profileUrl: String(r.profile_url),
      verificationStatus: String(r.verification_status) as 'verified' | 'unverified',
      isReported: Number(r.is_reported) === 1,
      createdAt: String(r.created_at),
    }))
    .filter((m) => {
      if (filters?.industry && !m.industry.toLowerCase().includes(filters.industry.toLowerCase())) {
        return false;
      }
      if (
        filters?.expertise &&
        !m.expertise.some((e) => e.toLowerCase().includes(filters.expertise!.toLowerCase()))
      ) {
        return false;
      }
      if (
        filters?.language &&
        !m.languages.some((l) => l.toLowerCase().includes(filters.language!.toLowerCase()))
      ) {
        return false;
      }
      return true;
    });
}

export function requestMentoringSession(
  menteeUserId: string,
  input: { mentorId: string; topic: string; scheduledAt: string; questions?: string }
) {
  const db = getDb();
  const mentor = db.prepare('SELECT id FROM mentors WHERE id = ?').get(input.mentorId);
  if (!mentor) return null;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO mentoring_sessions (id, mentor_id, mentee_user_id, topic, scheduled_at, questions, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'requested', ?, ?)`
  ).run(
    id,
    input.mentorId,
    menteeUserId,
    input.topic.trim(),
    input.scheduledAt,
    (input.questions ?? '').trim(),
    now,
    now
  );

  return listMentoringSessions(menteeUserId).find((s) => s.id === id)!;
}

export function listMentoringSessions(userId: string) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT ms.*, m.name as mentor_name, m.current_role as mentor_role
       FROM mentoring_sessions ms
       JOIN mentors m ON m.id = ms.mentor_id
       WHERE ms.mentee_user_id = ? OR m.user_id = ?
       ORDER BY ms.created_at DESC`
    )
    .all(userId, userId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    mentorId: String(r.mentor_id),
    mentorName: String(r.mentor_name),
    mentorRole: String(r.mentor_role),
    menteeUserId: String(r.mentee_user_id),
    topic: String(r.topic),
    scheduledAt: String(r.scheduled_at),
    questions: String(r.questions || ''),
    status: String(r.status),
    feedbackRating: r.feedback_rating !== null ? Number(r.feedback_rating) : null,
    feedbackComment: String(r.feedback_comment || ''),
    createdAt: String(r.created_at),
  }));
}

export function updateMentoringSession(
  userId: string,
  sessionId: string,
  patch: { status?: string; scheduledAt?: string; feedbackRating?: number; feedbackComment?: string }
) {
  const db = getDb();
  const existing = db
    .prepare(
      `SELECT ms.id FROM mentoring_sessions ms
       JOIN mentors m ON m.id = ms.mentor_id
       WHERE ms.id = ? AND (ms.mentee_user_id = ? OR m.user_id = ?)`
    )
    .get(sessionId, userId, userId);
  if (!existing) return null;

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE mentoring_sessions
     SET status = COALESCE(?, status),
         scheduled_at = COALESCE(?, scheduled_at),
         feedback_rating = COALESCE(?, feedback_rating),
         feedback_comment = COALESCE(?, feedback_comment),
         updated_at = ?
     WHERE id = ?`
  ).run(
    patch.status ?? null,
    patch.scheduledAt ?? null,
    patch.feedbackRating ?? null,
    patch.feedbackComment ?? null,
    now,
    sessionId
  );

  return listMentoringSessions(userId).find((s) => s.id === sessionId) ?? null;
}

export function reportMentor(userId: string, mentorId: string, reason: string) {
  const db = getDb();
  const res = db.prepare('UPDATE mentors SET is_reported = 1 WHERE id = ?').run(mentorId);
  if (res.changes === 0) return false;
  logEcosystemAudit(userId, 'mentor_reported', 'mentor', mentorId, reason);
  return true;
}

// ==========================================
// 2. College & University Career Management
// ==========================================

export function createInstitution(
  adminUserId: string,
  input: { name: string; city: string; departments: string[] }
) {
  const db = getDb();
  const id = crypto.randomUUID();
  const inviteCode = `CAMPUS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO institutions (id, admin_user_id, name, city, invite_code, departments_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, adminUserId, input.name.trim(), input.city.trim(), inviteCode, JSON.stringify(input.departments), now);

  db.prepare(
    `INSERT INTO institution_memberships (id, institution_id, user_id, role, department, share_profile_consent, joined_at)
     VALUES (?, ?, ?, 'placement_officer', 'Placement Cell', 1, ?)`
  ).run(crypto.randomUUID(), id, adminUserId, now);

  return getInstitutionForUser(adminUserId, id)!;
}

export function joinInstitutionByCode(
  userId: string,
  input: { inviteCode: string; department: string; shareProfileConsent: boolean }
) {
  const db = getDb();
  const inst = db
    .prepare('SELECT id FROM institutions WHERE invite_code = ?')
    .get(input.inviteCode.trim().toUpperCase()) as { id: string } | undefined;
  if (!inst) return null;

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO institution_memberships (id, institution_id, user_id, role, department, share_profile_consent, joined_at)
     VALUES (?, ?, ?, 'student', ?, ?, ?)
     ON CONFLICT(institution_id, user_id) DO UPDATE SET
       department = excluded.department,
       share_profile_consent = excluded.share_profile_consent`
  ).run(
    crypto.randomUUID(),
    inst.id,
    userId,
    input.department.trim(),
    input.shareProfileConsent ? 1 : 0,
    now
  );

  return getInstitutionForUser(userId, inst.id);
}

export function listUserInstitutions(userId: string) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT i.*, m.role as member_role, m.department, m.share_profile_consent
       FROM institutions i
       JOIN institution_memberships m ON m.institution_id = i.id
       WHERE m.user_id = ?
       ORDER BY i.created_at DESC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    city: String(r.city),
    inviteCode: r.member_role === 'placement_officer' ? String(r.invite_code) : undefined,
    departments: JSON.parse(String(r.departments_json)) as string[],
    memberRole: String(r.member_role),
    department: String(r.department),
    shareProfileConsent: Number(r.share_profile_consent) === 1,
    createdAt: String(r.created_at),
  }));
}

export function getInstitutionForUser(userId: string, institutionId: string) {
  const inst = listUserInstitutions(userId).find((i) => i.id === institutionId);
  if (!inst) return null;

  const db = getDb();
  const opportunities = db
    .prepare(
      'SELECT * FROM institution_opportunities WHERE institution_id = ? ORDER BY created_at DESC'
    )
    .all(institutionId);

  let studentsSummary: Array<{
    userId: string;
    fullName: string;
    department: string;
    profileCompletionPct: number;
    skillsCount: number;
  }> = [];

  if (inst.memberRole === 'placement_officer') {
    const members = db
      .prepare(
        `SELECT m.user_id, m.department, m.share_profile_consent
         FROM institution_memberships m
         WHERE m.institution_id = ? AND m.role = 'student'`
      )
      .all(institutionId) as Array<{
      user_id: string;
      department: string;
      share_profile_consent: number;
    }>;

    // Privacy rule: ONLY include students who explicitly consented to share_profile_consent
    studentsSummary = members
      .filter((m) => m.share_profile_consent === 1)
      .map((m) => {
        const p = getCareerProfile(m.user_id);
        return {
          userId: m.user_id,
          fullName: p.personalInfo.fullName,
          department: m.department,
          profileCompletionPct: p.completion.percentage,
          skillsCount:
            p.skills.languages.length + p.skills.frameworks.length + p.skills.technical.length,
        };
      });

    logEcosystemAudit(
      userId,
      'institution_view_students',
      'institution',
      institutionId,
      `Placement officer viewed ${studentsSummary.length} consented student profile summaries.`
    );
  }

  return {
    ...inst,
    opportunities,
    studentsSummary,
  };
}

export function createInstitutionOpportunity(
  officerUserId: string,
  institutionId: string,
  input: { title: string; company: string; eligibility?: string; description: string; deadlineAt?: string }
) {
  const db = getDb();
  const membership = db
    .prepare(
      "SELECT role FROM institution_memberships WHERE institution_id = ? AND user_id = ? AND role = 'placement_officer'"
    )
    .get(institutionId, officerUserId);
  if (!membership) return null;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO institution_opportunities (id, institution_id, title, company, eligibility, description, deadline_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    institutionId,
    input.title.trim(),
    input.company.trim(),
    (input.eligibility ?? '').trim(),
    input.description.trim(),
    input.deadlineAt ?? '',
    now
  );

  return getInstitutionForUser(officerUserId, institutionId);
}

// ==========================================
// 3. Employer & Recruiter Integration
// ==========================================

export function registerEmployerProfile(
  userId: string,
  input: {
    companyName: string;
    industry: string;
    careersUrl?: string;
    description: string;
    contactEmail: string;
  }
) {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM employers WHERE owner_user_id = ?').get(userId) as
    | { id: string }
    | undefined;
  const id = existing?.id ?? crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO employers (id, owner_user_id, company_name, industry, careers_url, description, contact_email, verification_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'unverified', ?)
     ON CONFLICT(owner_user_id) DO UPDATE SET
       company_name = excluded.company_name,
       industry = excluded.industry,
       careers_url = excluded.careers_url,
       description = excluded.description,
       contact_email = excluded.contact_email`
  ).run(
    id,
    userId,
    input.companyName.trim(),
    input.industry.trim(),
    (input.careersUrl ?? '').trim(),
    input.description.trim(),
    input.contactEmail.trim(),
    now
  );

  return db.prepare('SELECT * FROM employers WHERE id = ?').get(id);
}

export function createEmployerJob(
  ownerUserId: string,
  input: { title: string; location: string; eligibility?: string; description: string }
) {
  const db = getDb();
  const emp = db.prepare('SELECT id FROM employers WHERE owner_user_id = ?').get(ownerUserId) as
    | { id: string }
    | undefined;
  if (!emp) return null;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO employer_jobs (id, employer_id, title, location, eligibility, description, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
  ).run(
    id,
    emp.id,
    input.title.trim(),
    input.location.trim(),
    (input.eligibility ?? '').trim(),
    input.description.trim(),
    now
  );

  return db.prepare('SELECT * FROM employer_jobs WHERE id = ?').get(id);
}

export function listEmployerJobs() {
  const db = getDb();
  return db
    .prepare(
      `SELECT ej.*, e.company_name, e.industry, e.verification_status
       FROM employer_jobs ej
       JOIN employers e ON e.id = ej.employer_id
       WHERE ej.status = 'open'
       ORDER BY ej.created_at DESC`
    )
    .all();
}

export function applyToEmployerJob(candidateUserId: string, employerJobId: string) {
  const db = getDb();
  const job = db.prepare('SELECT id FROM employer_jobs WHERE id = ?').get(employerJobId);
  if (!job) return null;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO employer_applications (id, employer_job_id, candidate_user_id, stage, note, updated_at, created_at)
     VALUES (?, ?, ?, 'submitted', '', ?, ?)`
  ).run(id, employerJobId, candidateUserId, now, now);

  return db
    .prepare('SELECT * FROM employer_applications WHERE employer_job_id = ? AND candidate_user_id = ?')
    .get(employerJobId, candidateUserId);
}

export function discoverConsentedCandidates(employerUserId: string, skillQuery?: string) {
  const db = getDb();
  const emp = db.prepare('SELECT id FROM employers WHERE owner_user_id = ?').get(employerUserId) as
    | { id: string }
    | undefined;
  if (!emp) return null;

  const consentedUsers = db
    .prepare('SELECT user_id FROM user_ecosystem_settings WHERE candidate_discovery_consent = 1')
    .all() as Array<{ user_id: string }>;

  const results = consentedUsers
    .map((u) => {
      const p = getCareerProfile(u.user_id);
      const skills = [
        ...p.skills.languages,
        ...p.skills.frameworks,
        ...p.skills.databases,
        ...p.skills.technical,
      ];
      return {
        userId: u.user_id,
        fullName: p.personalInfo.fullName,
        location: p.personalInfo.location,
        careerStage: p.careerStage,
        summary: p.professionalSummary.summary,
        skills,
      };
    })
    .filter(
      (c) =>
        !skillQuery ||
        c.skills.some((s) => s.toLowerCase().includes(skillQuery.trim().toLowerCase()))
    );

  logEcosystemAudit(
    employerUserId,
    'employer_discover_candidates',
    'employer',
    emp.id,
    `Searched consented candidates (query="${skillQuery || 'all'}", returned=${results.length}).`
  );

  return results;
}

// ==========================================
// 4. Ecosystem Settings (Multilingual, International, Consent, Integrations, Plans)
// ==========================================

export function getEcosystemSettings(userId: string) {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM user_ecosystem_settings WHERE user_id = ?')
    .get(userId) as Record<string, unknown> | undefined;

  if (!row) {
    return {
      userId,
      preferredLanguage: 'en',
      country: 'India',
      currency: 'INR',
      candidateDiscoveryConsent: false,
      integrations: {
        googleCalendar: false,
        githubSync: false,
        emailReminders: false,
      },
      planTier: 'free',
      updatedAt: new Date().toISOString(),
    };
  }

  return {
    userId: String(row.user_id),
    preferredLanguage: String(row.preferred_language),
    country: String(row.country),
    currency: String(row.currency),
    candidateDiscoveryConsent: Number(row.candidate_discovery_consent) === 1,
    integrations: JSON.parse(String(row.integrations_json || '{}')) as Record<string, boolean>,
    planTier: String(row.plan_tier),
    updatedAt: String(row.updated_at),
  };
}

export function updateEcosystemSettings(
  userId: string,
  patch: {
    preferredLanguage?: string;
    country?: string;
    currency?: string;
    candidateDiscoveryConsent?: boolean;
    integrations?: Record<string, boolean>;
    planTier?: string;
  }
) {
  const current = getEcosystemSettings(userId);
  const next = {
    preferredLanguage: patch.preferredLanguage ?? current.preferredLanguage,
    country: patch.country ?? current.country,
    currency: patch.currency ?? current.currency,
    candidateDiscoveryConsent:
      patch.candidateDiscoveryConsent !== undefined
        ? patch.candidateDiscoveryConsent
        : current.candidateDiscoveryConsent,
    integrations: { ...current.integrations, ...(patch.integrations ?? {}) },
    planTier: patch.planTier ?? current.planTier,
  };
  const now = new Date().toISOString();
  const db = getDb();

  db.prepare(
    `INSERT INTO user_ecosystem_settings (
      user_id, preferred_language, country, currency, candidate_discovery_consent, integrations_json, plan_tier, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      preferred_language = excluded.preferred_language,
      country = excluded.country,
      currency = excluded.currency,
      candidate_discovery_consent = excluded.candidate_discovery_consent,
      integrations_json = excluded.integrations_json,
      plan_tier = excluded.plan_tier,
      updated_at = excluded.updated_at`
  ).run(
    userId,
    next.preferredLanguage,
    next.country,
    next.currency,
    next.candidateDiscoveryConsent ? 1 : 0,
    JSON.stringify(next.integrations),
    next.planTier,
    now
  );

  return getEcosystemSettings(userId);
}
