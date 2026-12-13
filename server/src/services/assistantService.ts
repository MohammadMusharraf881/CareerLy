import crypto from 'node:crypto';
import { getAsyncDb } from '../db/dbAdapter.js';
import type { AssistantMessage } from '../types/index.js';
import { getCareerProfile } from './profileService.js';
import { listTargetJobs } from './jobService.js';
import { listLearningRoadmaps } from './roadmapService.js';
import { listAssessmentAttempts } from './assessmentService.js';
import { listMockInterviews } from './interviewService.js';
import { listResumeVersions } from './resumeImprovementService.js';
import { ASSESSMENT_BANK } from '../data/assessmentBank.js';
import { getComprehensiveCareerAnalytics } from './careerAnalyticsService.js';
import { listCareerGoals } from './readinessAndActionService.js';
import {
  evaluateRoleReadinessFromSnapshot,
  getCareerSnapshot,
} from './careerSnapshotService.js';
import { ROLE_SKILL_BENCHMARKS } from './skillNormalization.js';
import {
  listTransitionPlans,
  getPortfolioSettings,
} from './portfolioAndTransitionService.js';
import { listMentoringSessions } from './ecosystemNetworkService.js';
import { generateAiText, sanitizeUntrustedText } from './aiProviderService.js';

export async function listAssistantMessages(userId: string): Promise<AssistantMessage[]> {
  const db = getAsyncDb();
  const rows = await db.all<{ id: string; role: string; content: string; created_at: string }>(
    'SELECT id, role, content, created_at FROM assistant_messages WHERE user_id = ? ORDER BY created_at ASC',
    userId
  );

  return rows.map((r) => ({
    id: r.id,
    role: r.role as 'user' | 'assistant',
    content: r.content,
    createdAt: r.created_at,
  }));
}

export async function clearAssistantMessages(userId: string): Promise<void> {
  const db = getAsyncDb();
  await db.run('DELETE FROM assistant_messages WHERE user_id = ?', userId);
}

export async function generateAssistantReply(
  userId: string,
  prompt: string
): Promise<AssistantMessage[]> {
  const snapshot = await getCareerSnapshot(userId);
  const profile = await getCareerProfile(userId);
  const jobs = await listTargetJobs(userId);
  const roadmaps = await listLearningRoadmaps(userId);
  const assessments = await listAssessmentAttempts(userId);
  const mocks = await listMockInterviews(userId);
  const resumeVersions = await listResumeVersions(userId);

  const lower = prompt.toLowerCase();
  const topJob = jobs[0] ?? null;
  const activeRoadmap = roadmaps[0] ?? null;
  const latestAssessment = assessments[0] ?? null;
  const latestMock = mocks[0] ?? null;

  let aiReplyText: string | null = null;
  try {
    const analytics = await getComprehensiveCareerAnalytics(userId, '30d');
    const goals = await listCareerGoals(userId);
    const contextPayload = {
      name: profile.personalInfo.fullName,
      careerStage: snapshot.profileSummary.careerStage,
      profileCompletionPct: snapshot.profileSummary.completionPercentage,
      activeResume: snapshot.profileSummary.resumeFilename,
      resumeClaimsVsEvidence: snapshot.resumeIntelligence,
      verifiedOrDemonstratedSkills: snapshot.skillsOverview
        .filter((s) => s.assessed || s.projectEvidenced)
        .map((s) => `${s.displayName} (${s.highestClassification})`)
        .slice(0, 15),
      unverifiedClaimedSkills: snapshot.resumeIntelligence.unverifiedClaimedSkills.slice(0, 8),
      projects: profile.projects.slice(0, 3).map((p) => ({
        title: sanitizeUntrustedText(p.title, 80),
        technologies: p.technologies,
      })),
      targetJobs: snapshot.targetJobsSummary.jobs.slice(0, 3),
      activeRoadmap: activeRoadmap
        ? { title: activeRoadmap.title, progressPct: activeRoadmap.progressPercentage }
        : null,
      assessmentSignals: snapshot.assessmentSignals,
      interviewSignals: snapshot.interviewSignals,
      outcomeSignals: snapshot.outcomeSignals,
      roleReadiness: snapshot.roleReadiness.slice(0, 3),
      recommendedNextActions: snapshot.recommendedNextActions.slice(0, 4),
      funnelOverview: analytics.overview,
      goals: goals.slice(0, 3).map((g) => ({ title: g.title, progressPct: g.progressPercentage })),
    };

    const aiRes = await generateAiText({
      userId,
      feature: 'career_assistant',
      systemPrompt:
        'You are Careerly AI Companion for Indian job seekers. Answer concisely and honestly using ONLY the provided Careerly CareerSnapshot and user data. Clearly distinguish claimed skills, learning completion, project evidence, and verified assessments. Never invent skills, jobs, or hiring probabilities.',
      userPrompt: `User Question: ${sanitizeUntrustedText(prompt, 1000)}\n\nAuthenticated Career Snapshot Context:\n${JSON.stringify(contextPayload)}`,
      temperature: 0.4,
    });
    aiReplyText = aiRes.text;
  } catch {
    // Fall back gracefully to deterministic snapshot responder when AI key is unavailable
  }

  const lines: string[] = [];
  if (aiReplyText) {
    lines.push(aiReplyText);
  } else if (lower.includes('mentor') || lower.includes('discuss with')) {
    const sessions = await listMentoringSessions(userId);
    const transitions = await listTransitionPlans(userId);
    lines.push('Here is what you can discuss in your next mentoring session:');
    if (profile.projects.length > 0) {
      lines.push(`- Review how you present your project **"${profile.projects[0].title}"** for target interviews.`);
    }
    if (transitions.length > 0) {
      lines.push(
        `- Get feedback on your **${transitions[0].currentRole} → ${transitions[0].targetRole}** transition plan (${transitions[0].missingSkills.slice(0, 3).join(', ') || 'core skills'}).`
      );
    }
    if (sessions.length > 0) {
      lines.push(`\nYou currently have ${sessions.length} mentoring session(s) recorded.`);
    }
  } else if (lower.includes('showcase') || lower.includes('portfolio')) {
    const portfolio = await getPortfolioSettings(userId);
    if (profile.projects.length === 0) {
      lines.push('Add projects in **My Career Profile** first, then configure your public showcase in **Career Portfolio**.');
    } else {
      lines.push(`You have ${profile.projects.length} project(s) ready to showcase (${profile.projects.map((p) => p.title).join(', ')}).`);
      lines.push(`Your portfolio is currently **${portfolio.isPublic ? 'Public' : 'Private'}** (slug: \`${portfolio.slug}\`).`);
    }
  } else if (lower.includes('transition')) {
    const transitions = await listTransitionPlans(userId);
    if (transitions.length === 0) {
      lines.push(
        'You have not created a Career Transition Plan yet. Open **Transition Planner** to compare your current role against a target role and generate milestones.'
      );
    } else {
      const t = transitions[0];
      lines.push(`Latest transition plan: **${t.currentRole} → ${t.targetRole}**`);
      lines.push(`- **Transferable skills:** ${t.transferableSkills.join(', ') || 'Core experience'}`);
      lines.push(`- **Missing skills to build:** ${t.missingSkills.join(', ') || 'None'}`);
    }
  } else if (lower.includes('funnel') || lower.includes('interview call') || lower.includes('pattern') || lower.includes('application')) {
    const analytics = await getComprehensiveCareerAnalytics(userId, 'all');
    const apps = analytics.overview.applicationsSubmitted;
    if (apps === 0) {
      lines.push(
        'You have not recorded any submitted applications yet. Save or mark jobs as Applied in **Saved Jobs & Tracker** so I can analyze your application funnel and response patterns.'
      );
    } else {
      lines.push(`Based on your **${apps}** submitted application(s) (withdrawn excluded):`);
      lines.push(
        `- **Assessments reached:** ${analytics.funnel.stages.assessment} (${analytics.funnel.conversions.applicationToAssessmentPct ?? 0}%)`
      );
      lines.push(
        `- **Interviews reached:** ${analytics.funnel.stages.interview}`
      );
      lines.push(
        `- **Offers received:** ${analytics.funnel.stages.offerReceived}`
      );
      if (analytics.funnel.smallSampleWarning) {
        lines.push(`\n*Note:* ${analytics.funnel.smallSampleWarning}`);
      }
      if (analytics.outcomes.patterns.length > 0) {
        lines.push(`\n**Observed patterns:** ${analytics.outcomes.patterns.join(' ')}`);
      }
    }
  } else if (lower.includes('readiness') || lower.includes('strongest evidence') || lower.includes('alignment')) {
    const roles = Object.keys(ROLE_SKILL_BENCHMARKS).slice(0, 4);
    const evals = roles.map((r) => evaluateRoleReadinessFromSnapshot(snapshot, r));
    evals.sort((a, b) => b.evidencePoints - a.evidencePoints);
    const best = evals[0];
    lines.push(
      `Across evaluated target roles, your strongest alignment is currently **${best.targetRole}** (**${best.classification}**, ${best.evidencePoints}/100 evidence points).`
    );
    if (best.assessedMatched.length > 0) lines.push(`- **Assessed skills:** ${best.assessedMatched.join(', ')}`);
    else if (best.claimedMatched.length > 0) lines.push(`- **Claimed skills:** ${best.claimedMatched.join(', ')}`);
    if (best.gaps.length > 0) lines.push(`- **Gaps to close:** ${best.gaps[0]}`);
    lines.push(`\n*Disclaimer:* ${best.disclaimer}`);
  } else if (lower.includes('frequently') || lower.includes('most common') || lower.includes('demand')) {
    const analytics = await getComprehensiveCareerAnalytics(userId, 'all');
    if (analytics.skillDemand.topRequestedSkills.length === 0) {
      lines.push('No job descriptions have been analyzed yet. Sync or save jobs to see skill demand.');
    } else {
      lines.push(
        `Top requested skills across your analyzed listings: ${analytics.skillDemand.topRequestedSkills
          .slice(0, 5)
          .map((s) => `${s.skill} (${s.count})`)
          .join(', ')}.`
      );
      if (analytics.skillDemand.recurringMissingSkills.length > 0) {
        lines.push(
          `Recurring missing skills in your profile: **${analytics.skillDemand.recurringMissingSkills
            .slice(0, 4)
            .map((s) => s.skill)
            .join(', ')}**.`
        );
      }
    }
  } else if (lower.includes('week') || lower.includes('focus') || lower.includes('priority')) {
    const actions = snapshot.recommendedNextActions;
    const goals = await listCareerGoals(userId);
    if (actions.length === 0) {
      lines.push('No urgent next-best actions pending! You can set a new career goal in **Goals & Reports**.');
    } else {
      lines.push('Here are your top prioritized next-best actions based on your Career Snapshot:');
      actions.slice(0, 3).forEach((a, i) => {
        lines.push(`${i + 1}. **[${a.priority.toUpperCase()}] ${a.title}** — ${a.reason} *(Source: ${a.supportingData})*`);
      });
    }
    if (goals.length > 0) {
      lines.push(`\nActive goal: **${goals[0].title}** (${goals[0].progressPercentage}% milestones complete).`);
    }
  } else if (lower.includes('today') || lower.includes('next') || lower.includes('prepare')) {
    lines.push('Here is your personalized preparation plan based on your current Careerly data:');
    if (activeRoadmap) {
      const nextTasks = activeRoadmap.weeks.flatMap((w) => w.tasks).filter((t) => !t.completed).slice(0, 3);
      if (nextTasks.length > 0) {
        lines.push(`\n**1. Learning Roadmap ("${activeRoadmap.title}"):**`);
        nextTasks.forEach((t) => lines.push(`- ${t.title} (~${t.estimatedHours}h)`));
      }
    } else if (topJob && topJob.fitAnalysis.missingCriticalSkills.length > 0) {
      lines.push(
        `\n**1. Address Top Skill Gaps for ${topJob.title}:** ${topJob.fitAnalysis.missingCriticalSkills.slice(0, 3).join(', ')}. Generate a roadmap in **Learning Roadmaps** to break this into weekly tasks.`
      );
    } else {
      lines.push('\n**1. Set a Target Job:** You have not added a target job description yet. Adding one will let me tailor your daily plan.');
    }

    if (latestAssessment && latestAssessment.weakTopics.length > 0) {
      lines.push(
        `\n**2. Assessment Revision:** Your last assessment (${latestAssessment.accuracy}%) flagged weak topics: ${latestAssessment.weakTopics.join(', ')}.`
      );
    }
    if (latestMock?.summary?.recurringWeaknesses.length) {
      lines.push(
        `\n**3. Interview Practice:** Focus on: ${latestMock.summary.recurringWeaknesses[0]}`
      );
    }
  } else if (lower.includes('which skill') || lower.includes('skill gap') || lower.includes('unresolved')) {
    if (!topJob) {
      lines.push(
        'I do not see a target job description in your account yet. Please add a target job on the **Target Jobs & Fit** page so I can identify your exact skill gaps.'
      );
    } else {
      lines.push(`For your target role **${topJob.title}**${topJob.company ? ` at ${topJob.company}` : ''} (Current Fit: **${topJob.fitAnalysis.fitScore}%**):`);
      if (topJob.fitAnalysis.missingCriticalSkills.length > 0) {
        lines.push(`- **Critical unresolved gaps:** ${topJob.fitAnalysis.missingCriticalSkills.join(', ')}`);
      } else {
        lines.push('- **Critical skills:** All extracted critical skills are matched in your profile.');
      }
      if (topJob.fitAnalysis.missingOptionalSkills.length > 0) {
        lines.push(`- **Optional skills to consider:** ${topJob.fitAnalysis.missingOptionalSkills.join(', ')}`);
      }
    }
  } else if (lower.includes('project') && lower.includes('question')) {
    if (profile.projects.length === 0) {
      lines.push(
        'I do not see any projects in your Career Profile yet. Add a project in **My Career Profile** so I can generate project-specific interview questions.'
      );
    } else {
      const proj = profile.projects[0];
      lines.push(`Based on your project **${proj.title}**${proj.technologies.length ? ` (${proj.technologies.join(', ')})` : ''}:`);
      lines.push(`1. What problem does "${proj.title}" solve, and how did you design its architecture?`);
      lines.push(`2. Why did you choose ${proj.technologies[0] || 'your tech stack'} over alternatives?`);
      lines.push('3. What was the hardest technical challenge or bug you resolved?');
      lines.push('4. How did you test and validate correctness?');
      lines.push('5. What would you improve if you scaled this project 10x?');
    }
  } else if (lower.includes('sql')) {
    const sqlQs = ASSESSMENT_BANK.filter((q) => q.category === 'sql_databases');
    lines.push(
      `Here are SQL practice questions${topJob ? ` relevant to **${topJob.title}**` : ''}:`
    );
    sqlQs.forEach((q, idx) => {
      lines.push(`${idx + 1}. **${q.topic}:** ${q.question}`);
    });
    lines.push('\n4. Explain the difference between clustered and non-clustered indexes.');
    lines.push('5. Write a query using a window function (`ROW_NUMBER()` or `RANK()`) to find the top 2 records per group.');
  } else if (lower.includes('assessment') || lower.includes('poorly') || lower.includes('score')) {
    if (!latestAssessment) {
      lines.push('You have not completed any online assessments yet. Try one in **Assessment Practice** first.');
    } else {
      lines.push(
        `In your most recent **${latestAssessment.category}** assessment, you scored **${latestAssessment.accuracy}%** (${latestAssessment.correctCount}/${latestAssessment.totalQuestions}) in ${latestAssessment.timeTakenSeconds}s.`
      );
      if (latestAssessment.weakTopics.length > 0) {
        lines.push(`- **Topics missed:** ${latestAssessment.weakTopics.join(', ')}`);
        lines.push(`- **Recommended action:** ${latestAssessment.recommendations[0] || 'Review the question explanations and re-practice.'}`);
      } else {
        lines.push('- You had no missed topics in that attempt!');
      }
    }
  } else if (lower.includes('improved') || lower.includes('progress') || lower.includes('resume')) {
    lines.push('Here is your preparation progress summary:');
    lines.push(`- **Profile Completion:** ${profile.completion.percentage}%`);
    lines.push(`- **Resume Versions Created:** ${resumeVersions.length}`);
    lines.push(`- **Learning Roadmaps:** ${roadmaps.length} (${activeRoadmap ? `${activeRoadmap.progressPercentage}% complete on latest` : 'none yet'})`);
    lines.push(`- **Mock Interviews:** ${mocks.length}`);
    lines.push(`- **Assessments Completed:** ${assessments.length}`);
    if (topJob) {
      lines.push(`- **Current Job Fit (${topJob.title}):** ${topJob.fitAnalysis.fitScore}%`);
    }
  } else {
    lines.push(
      `I have access to your Career Profile (${profile.completion.percentage}% complete), ${jobs.length} target job(s), ${roadmaps.length} roadmap(s), ${mocks.length} mock interview(s), and ${assessments.length} assessment attempt(s).`
    );
    lines.push(
      'Try asking: "What should I prepare today?", "Which skill gaps are still unresolved?", "Generate interview questions based on my project", or "Why did I perform poorly in my last assessment?"'
    );
  }

  const db = getAsyncDb();
  const now1 = new Date().toISOString();
  const now2 = new Date(Date.now() + 1).toISOString();
  const userMsg: AssistantMessage = {
    id: crypto.randomUUID(),
    role: 'user',
    content: prompt.trim(),
    createdAt: now1,
  };
  const assistantMsg: AssistantMessage = {
    id: crypto.randomUUID(),
    role: 'assistant',
    content: lines.join('\n'),
    createdAt: now2,
  };

  await db.transaction(async (tx) => {
    await tx.run(
      'INSERT INTO assistant_messages (id, user_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
      userMsg.id,
      userId,
      userMsg.role,
      userMsg.content,
      userMsg.createdAt
    );
    await tx.run(
      'INSERT INTO assistant_messages (id, user_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
      assistantMsg.id,
      userId,
      assistantMsg.role,
      assistantMsg.content,
      assistantMsg.createdAt
    );
  });

  return [userMsg, assistantMsg];
}
