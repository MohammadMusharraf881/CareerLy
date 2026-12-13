import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

let dbInstance: DatabaseSync | null = null;

export function getDataDir(): string {
  return process.env.CAREERLY_DATA_DIR || path.resolve(process.cwd(), 'data');
}

export function getUploadsDir(): string {
  const dir = path.join(getDataDir(), 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function initDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath = dbPath ?? path.join(getDataDir(), 'careerly.db');
  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  if (resolvedPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      terms_accepted_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      remember_me INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS resumes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      stored_filename TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      mime_type TEXT NOT NULL,
      upload_date TEXT NOT NULL,
      processing_status TEXT NOT NULL,
      error_message TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_resumes_user_active ON resumes(user_id, is_active);

    CREATE TABLE IF NOT EXISTS resume_extractions (
      id TEXT PRIMARY KEY,
      resume_id TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      raw_text TEXT NOT NULL,
      extracted_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (resume_id) REFERENCES resumes(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS career_profiles (
      user_id TEXT PRIMARY KEY,
      career_stage TEXT NOT NULL DEFAULT 'entry_level',
      profile_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS target_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      company TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      extracted_requirements_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'saved',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_target_jobs_user ON target_jobs(user_id);

    CREATE TABLE IF NOT EXISTS resume_versions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      target_job_id TEXT,
      version_name TEXT NOT NULL,
      base_profile_json TEXT NOT NULL,
      updated_profile_json TEXT NOT NULL,
      suggestions_json TEXT NOT NULL,
      missing_keywords_json TEXT NOT NULL,
      weak_bullet_count INTEGER NOT NULL DEFAULT 0,
      sections_needing_work_json TEXT NOT NULL,
      change_history_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_job_id) REFERENCES target_jobs(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_resume_versions_user ON resume_versions(user_id);

    CREATE TABLE IF NOT EXISTS learning_roadmaps (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      target_job_id TEXT,
      title TEXT NOT NULL,
      target_date TEXT NOT NULL DEFAULT '',
      hours_per_week INTEGER NOT NULL DEFAULT 8,
      skill_gaps_json TEXT NOT NULL,
      weeks_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_job_id) REFERENCES target_jobs(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_learning_roadmaps_user ON learning_roadmaps(user_id);

    CREATE TABLE IF NOT EXISTS interview_questions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      target_job_id TEXT,
      category TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      question TEXT NOT NULL,
      framework TEXT NOT NULL,
      sample_answer TEXT NOT NULL,
      evaluating TEXT NOT NULL,
      follow_up_questions_json TEXT NOT NULL,
      source_context TEXT NOT NULL,
      bookmarked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_job_id) REFERENCES target_jobs(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_interview_questions_user ON interview_questions(user_id);

    CREATE TABLE IF NOT EXISTS interview_practice_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      user_answer TEXT NOT NULL,
      evaluation_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (question_id) REFERENCES interview_questions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS mock_interviews (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      target_job_id TEXT,
      role_title TEXT NOT NULL,
      categories_json TEXT NOT NULL,
      time_limit_minutes INTEGER,
      turns_json TEXT NOT NULL,
      summary_json TEXT,
      status TEXT NOT NULL DEFAULT 'in_progress',
      created_at TEXT NOT NULL,
      completed_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_job_id) REFERENCES target_jobs(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_mock_interviews_user ON mock_interviews(user_id);

    CREATE TABLE IF NOT EXISTS assessment_attempts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      total_questions INTEGER NOT NULL,
      correct_count INTEGER NOT NULL,
      accuracy INTEGER NOT NULL,
      time_taken_seconds INTEGER NOT NULL,
      questions_json TEXT NOT NULL,
      answers_json TEXT NOT NULL,
      weak_topics_json TEXT NOT NULL,
      recommendations_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_assessment_attempts_user ON assessment_attempts(user_id);

    CREATE TABLE IF NOT EXISTS bookmarked_assessment_questions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      category TEXT NOT NULL,
      question_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(user_id, question_id)
    );

    CREATE TABLE IF NOT EXISTS assistant_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS discovered_jobs (
      id TEXT PRIMARY KEY,
      external_id TEXT NOT NULL,
      source_name TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_url TEXT NOT NULL,
      apply_url TEXT NOT NULL,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      company_url TEXT NOT NULL DEFAULT '',
      industry TEXT NOT NULL DEFAULT 'Technology',
      location TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT 'India',
      work_arrangement TEXT NOT NULL DEFAULT 'onsite',
      employment_type TEXT NOT NULL DEFAULT 'full_time',
      experience_level TEXT NOT NULL DEFAULT '0-1',
      salary_min_lpa REAL,
      salary_max_lpa REAL,
      salary_display TEXT NOT NULL DEFAULT '',
      education_requirements TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      extracted_requirements_json TEXT NOT NULL,
      published_at TEXT,
      deadline_at TEXT,
      last_checked_at TEXT NOT NULL,
      freshness_status TEXT NOT NULL DEFAULT 'unconfirmed',
      verification_status TEXT NOT NULL DEFAULT 'unverified_source',
      suspicious_flags_json TEXT NOT NULL DEFAULT '[]',
      is_flagged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(source_name, external_id)
    );

    CREATE INDEX IF NOT EXISTS idx_discovered_jobs_title ON discovered_jobs(title);
    CREATE INDEX IF NOT EXISTS idx_discovered_jobs_company ON discovered_jobs(company);

    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      industry TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      careers_url TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      overview TEXT NOT NULL DEFAULT '',
      source_name TEXT NOT NULL,
      source_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS job_preferences (
      user_id TEXT PRIMARY KEY,
      target_roles_json TEXT NOT NULL DEFAULT '[]',
      preferred_industries_json TEXT NOT NULL DEFAULT '[]',
      preferred_locations_json TEXT NOT NULL DEFAULT '[]',
      min_salary_lpa REAL,
      preferred_arrangements_json TEXT NOT NULL DEFAULT '[]',
      preferred_employment_types_json TEXT NOT NULL DEFAULT '[]',
      notice_period TEXT NOT NULL DEFAULT '',
      immediate_joiner INTEGER NOT NULL DEFAULT 0,
      career_goals TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS job_alerts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      criteria_json TEXT NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'daily',
      in_app_enabled INTEGER NOT NULL DEFAULT 1,
      email_enabled INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS job_alert_notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      alert_id TEXT NOT NULL,
      job_id TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (alert_id) REFERENCES job_alerts(id) ON DELETE CASCADE,
      FOREIGN KEY (job_id) REFERENCES discovered_jobs(id) ON DELETE CASCADE,
      UNIQUE(alert_id, job_id)
    );

    CREATE TABLE IF NOT EXISTS job_activity_log (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      job_id TEXT NOT NULL,
      action TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_job_activity_user ON job_activity_log(user_id, action);
  `);

  // Safely extend target_jobs for Phase 3 integration without breaking Phase 1/2 rows
  const alterCols = [
    'ALTER TABLE target_jobs ADD COLUMN discovered_job_id TEXT',
    "ALTER TABLE target_jobs ADD COLUMN notes TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE target_jobs ADD COLUMN follow_up_date TEXT NOT NULL DEFAULT ''",
    'ALTER TABLE target_jobs ADD COLUMN resume_version_id TEXT',
  ];
  for (const sql of alterCols) {
    try {
      db.exec(sql);
    } catch {
      // Column already exists
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS application_status_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      target_job_id TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      changed_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_job_id) REFERENCES target_jobs(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_app_status_hist_user ON application_status_history(user_id, target_job_id);

    CREATE TABLE IF NOT EXISTS application_outcomes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      target_job_id TEXT NOT NULL,
      outcome TEXT NOT NULL,
      rejection_reason TEXT NOT NULL DEFAULT '',
      interview_feedback TEXT NOT NULL DEFAULT '',
      response_days INTEGER,
      recorded_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_job_id) REFERENCES target_jobs(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_app_outcomes_user ON application_outcomes(user_id);

    CREATE TABLE IF NOT EXISTS next_best_actions_state (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      action_key TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(user_id, action_key)
    );

    CREATE TABLE IF NOT EXISTS career_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      target_role TEXT NOT NULL DEFAULT '',
      target_date TEXT NOT NULL DEFAULT '',
      milestones_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_career_goals_user ON career_goals(user_id);

    CREATE TABLE IF NOT EXISTS analytics_preferences (
      user_id TEXT PRIMARY KEY,
      include_in_trends INTEGER NOT NULL DEFAULT 1,
      default_period TEXT NOT NULL DEFAULT '30d',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS career_portfolios (
      user_id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      headline TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 0,
      visibility_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS learning_resource_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      skill TEXT NOT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      provider TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      evidence_note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(user_id, resource_id)
    );

    CREATE TABLE IF NOT EXISTS mentors (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      intro TEXT NOT NULL,
      industry TEXT NOT NULL,
      "current_role" TEXT NOT NULL,
      expertise_json TEXT NOT NULL,
      years_experience INTEGER NOT NULL DEFAULT 0,
      topics_json TEXT NOT NULL,
      languages_json TEXT NOT NULL,
      availability TEXT NOT NULL DEFAULT '',
      pricing_display TEXT NOT NULL DEFAULT 'Free pilot',
      profile_url TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'unverified',
      is_reported INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS mentoring_sessions (
      id TEXT PRIMARY KEY,
      mentor_id TEXT NOT NULL,
      mentee_user_id TEXT NOT NULL,
      topic TEXT NOT NULL,
      scheduled_at TEXT NOT NULL,
      questions TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'requested',
      feedback_rating INTEGER,
      feedback_comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (mentor_id) REFERENCES mentors(id) ON DELETE CASCADE,
      FOREIGN KEY (mentee_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS institutions (
      id TEXT PRIMARY KEY,
      admin_user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      city TEXT NOT NULL DEFAULT '',
      invite_code TEXT NOT NULL UNIQUE,
      departments_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS institution_memberships (
      id TEXT PRIMARY KEY,
      institution_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student',
      department TEXT NOT NULL DEFAULT '',
      share_profile_consent INTEGER NOT NULL DEFAULT 1,
      joined_at TEXT NOT NULL,
      FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(institution_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS institution_opportunities (
      id TEXT PRIMARY KEY,
      institution_id TEXT NOT NULL,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      eligibility TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      deadline_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS employers (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL UNIQUE,
      company_name TEXT NOT NULL,
      industry TEXT NOT NULL DEFAULT '',
      careers_url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'unverified',
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS employer_jobs (
      id TEXT PRIMARY KEY,
      employer_id TEXT NOT NULL,
      title TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      eligibility TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL,
      FOREIGN KEY (employer_id) REFERENCES employers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS employer_applications (
      id TEXT PRIMARY KEY,
      employer_job_id TEXT NOT NULL,
      candidate_user_id TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'submitted',
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (employer_job_id) REFERENCES employer_jobs(id) ON DELETE CASCADE,
      FOREIGN KEY (candidate_user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(employer_job_id, candidate_user_id)
    );

    CREATE TABLE IF NOT EXISTS transition_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      transition_type TEXT NOT NULL,
      "current_role" TEXT NOT NULL,
      target_role TEXT NOT NULL,
      transferable_skills_json TEXT NOT NULL,
      missing_skills_json TEXT NOT NULL,
      recommended_projects_json TEXT NOT NULL,
      milestones_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_ecosystem_settings (
      user_id TEXT PRIMARY KEY,
      preferred_language TEXT NOT NULL DEFAULT 'en',
      country TEXT NOT NULL DEFAULT 'India',
      currency TEXT NOT NULL DEFAULT 'INR',
      candidate_discovery_consent INTEGER NOT NULL DEFAULT 0,
      integrations_json TEXT NOT NULL DEFAULT '{}',
      plan_tier TEXT NOT NULL DEFAULT 'free',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ecosystem_audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_usage_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      feature TEXT NOT NULL,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      success INTEGER NOT NULL DEFAULT 1,
      error_code TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_api_usage_date ON api_usage_logs(created_at);

    CREATE TABLE IF NOT EXISTS skill_evidence (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      normalized_skill TEXT NOT NULL,
      display_name TEXT NOT NULL,
      evidence_type TEXT NOT NULL,
      source_module TEXT NOT NULL,
      source_record_id TEXT NOT NULL,
      evidence_details TEXT NOT NULL,
      numeric_score REAL,
      verification_level TEXT NOT NULL,
      observed_at TEXT NOT NULL,
      synced_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(user_id, normalized_skill, evidence_type, source_module, source_record_id)
    );

    CREATE INDEX IF NOT EXISTS idx_skill_evidence_user ON skill_evidence(user_id);
    CREATE INDEX IF NOT EXISTS idx_skill_evidence_user_skill ON skill_evidence(user_id, normalized_skill);

    CREATE TABLE IF NOT EXISTS career_snapshots (
      user_id TEXT PRIMARY KEY,
      snapshot_json TEXT NOT NULL DEFAULT '{}',
      version INTEGER NOT NULL DEFAULT 1,
      is_stale INTEGER NOT NULL DEFAULT 1,
      stale_reason TEXT NOT NULL DEFAULT '',
      generated_at TEXT NOT NULL DEFAULT '',
      last_error TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_career_snapshots_stale ON career_snapshots(user_id, is_stale);
  `);

  dbInstance = db;
  return db;
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
