import crypto from 'node:crypto';
import mammoth from 'mammoth';
import type {
  AchievementRecord,
  CareerProfileData,
  CareerStage,
  CertificationRecord,
  EducationRecord,
  ProjectRecord,
  SkillsData,
  WorkExperienceRecord,
} from '../types/index.js';
import type { SupportedResumeType } from './fileValidation.js';

export class ResumeExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ResumeExtractionError';
  }
}

export interface ExtractionResult {
  rawText: string;
  profile: CareerProfileData;
  warnings: string[];
}

export async function extractTextFromDocument(
  buffer: Buffer,
  mimeType: SupportedResumeType
): Promise<string> {
  try {
    if (mimeType === 'application/pdf') {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const doc = await pdfjs.getDocument({
        data: new Uint8Array(buffer),
        useSystemFonts: true,
        verbosity: 0,
      }).promise;

      const pageTexts: string[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        let lastY: number | null = null;
        let pageStr = '';
        for (const item of content.items) {
          if (!('str' in item)) continue;
          const y = Array.isArray(item.transform) ? Number(item.transform[5]) : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) {
            pageStr += '\n' + item.str;
          } else {
            pageStr += (pageStr && !pageStr.endsWith('\n') && item.str ? ' ' : '') + item.str;
          }
          if (y !== null) lastY = y;
        }
        pageTexts.push(pageStr);
      }

      const text = pageTexts.join('\n').replace(/\r\n/g, '\n').trim();
      if (text.length < 20) {
        throw new ResumeExtractionError(
          'Could not extract readable text from this PDF. It may be a scanned image or corrupted document.'
        );
      }
      return text;
    }

    const result = await mammoth.extractRawText({ buffer });
    const text = (result?.value ?? '').replace(/\r\n/g, '\n').trim();
    if (text.length < 20) {
      throw new ResumeExtractionError(
        'Could not extract readable text from this DOCX file. The document appears to be empty or corrupted.'
      );
    }
    return text;
  } catch (err) {
    if (err instanceof ResumeExtractionError) throw err;
    throw new ResumeExtractionError(
      'Failed to parse the uploaded document. Please ensure the file is not corrupted or password-protected.'
    );
  }
}

type SectionKey =
  | 'header'
  | 'summary'
  | 'education'
  | 'experience'
  | 'skills'
  | 'projects'
  | 'certifications'
  | 'achievements';

const SECTION_PATTERNS: Array<{ key: SectionKey; regex: RegExp }> = [
  {
    key: 'summary',
    regex:
      /^(?:professional\s+summary|career\s+summary|executive\s+summary|summary|profile\s+summary|about\s+me|career\s+objective|objective|profile)$/i,
  },
  {
    key: 'education',
    regex:
      /^(?:education|academic\s+background|academic\s+qualifications?|educational\s+qualifications?|qualifications?)$/i,
  },
  {
    key: 'experience',
    regex:
      /^(?:work\s+experience|professional\s+experience|experience|employment\s+history|career\s+history|work\s+history|internships?|internships?\s*&\s*experience)$/i,
  },
  {
    key: 'skills',
    regex:
      /^(?:technical\s+skills|skills|core\s+competencies|key\s+skills|skills\s*&\s*tools|technologies|tech\s+stack|areas\s+of\s+expertise)$/i,
  },
  {
    key: 'projects',
    regex:
      /^(?:projects|academic\s+projects|personal\s+projects|key\s+projects|notable\s+projects|selected\s+projects)$/i,
  },
  {
    key: 'certifications',
    regex:
      /^(?:certifications?|licenses?\s*&\s*certifications?|certificates?|courses?\s*&\s*certifications?|training\s*&\s*certifications?)$/i,
  },
  {
    key: 'achievements',
    regex:
      /^(?:achievements?|awards?|honors?|honors?\s*&\s*awards?|awards?\s*&\s*achievements?|publications?|extracurricular(?:\s+activities)?|co-curricular(?:\s+activities)?|accomplishments?|activities)$/i,
  },
];

function detectSectionHeading(line: string): SectionKey | null {
  const cleaned = line
    .replace(/^[\s•\-*▪◦–—#]+/, '')
    .replace(/[:|\-–—]+$/, '')
    .trim();
  if (!cleaned || cleaned.length > 50) return null;
  for (const { key, regex } of SECTION_PATTERNS) {
    if (regex.test(cleaned)) {
      return key;
    }
  }
  return null;
}

function splitIntoSections(rawText: string): Record<SectionKey, string[]> {
  const sections: Record<SectionKey, string[]> = {
    header: [],
    summary: [],
    education: [],
    experience: [],
    skills: [],
    projects: [],
    certifications: [],
    achievements: [],
  };

  const lines = rawText
    .split('\n')
    .map((l) => l.replace(/\t/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0);

  let currentSection: SectionKey = 'header';
  for (const line of lines) {
    const detected = detectSectionHeading(line);
    if (detected) {
      currentSection = detected;
      continue;
    }
    sections[currentSection].push(line);
  }

  return sections;
}

const KNOWN_CITIES = [
  'bengaluru',
  'bangalore',
  'mumbai',
  'delhi',
  'new delhi',
  'hyderabad',
  'pune',
  'chennai',
  'kolkata',
  'noida',
  'gurugram',
  'gurgaon',
  'ahmedabad',
  'jaipur',
  'kochi',
  'chandigarh',
  'indore',
  'lucknow',
  'bhubaneswar',
  'coimbatore',
  'surat',
  'nagpur',
  'thiruvananthapuram',
  'visakhapatnam',
  'mysuru',
  'mysore',
  'vadodara',
  'india',
  'remote',
];

function normalizeUrl(raw: string): string {
  const trimmed = raw.replace(/[),.;]+$/, '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function extractPersonalInfo(headerLines: string[], fullText: string) {
  const topBlock = headerLines.slice(0, 12).join('\n');
  const searchArea = topBlock || fullText.slice(0, 1200);

  const emailMatch = searchArea.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const email = emailMatch ? emailMatch[0].toLowerCase() : '';

  const phoneMatch = searchArea.match(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{5}[\s.-]?\d{5}|\+?\d{1,3}[\s.-]?\d{3}[\s.-]?\d{3}[\s.-]?\d{4}/
  );
  const phone = phoneMatch ? phoneMatch[0].trim() : '';

  const linkedinMatch = fullText.match(
    /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9_.-]+\/?/i
  );
  const linkedinUrl = linkedinMatch ? normalizeUrl(linkedinMatch[0]) : '';

  const githubMatch = fullText.match(
    /(?:https?:\/\/)?(?:www\.)?github\.com\/[a-zA-Z0-9_.-]+\/?/i
  );
  const githubUrl = githubMatch ? normalizeUrl(githubMatch[0]) : '';

  const urlMatches = fullText.match(/https?:\/\/[^\s,;|)]+/gi) ?? [];
  const portfolioCandidate = urlMatches.find(
    (u) => !/linkedin\.com/i.test(u) && !/github\.com/i.test(u)
  );
  const portfolioUrl = portfolioCandidate ? normalizeUrl(portfolioCandidate) : '';

  let location = '';
  for (const line of headerLines.slice(0, 10)) {
    const lower = line.toLowerCase();
    if (KNOWN_CITIES.some((c) => lower.includes(c))) {
      // Try extracting city/state token separated by | or • or comma
      const parts = line.split(/[|•·]/).map((p) => p.trim());
      const locPart = parts.find((p) => KNOWN_CITIES.some((c) => p.toLowerCase().includes(c)));
      if (locPart && locPart.length <= 60) {
        location = locPart;
        break;
      }
    }
  }

  let fullName = '';
  for (const line of headerLines.slice(0, 5)) {
    if (
      /^(?:resume|curriculum\s+vitae|cv)$/i.test(line) ||
      /@/.test(line) ||
      /https?:\/\//i.test(line) ||
      /linkedin\.com|github\.com/i.test(line) ||
      /\d{5,}/.test(line)
    ) {
      continue;
    }
    const cleanCandidate = line.replace(/[|•·].*$/, '').trim();
    if (cleanCandidate.length >= 2 && cleanCandidate.length <= 60 && /^[a-zA-Z\s.'-]+$/.test(cleanCandidate)) {
      fullName = cleanCandidate;
      break;
    }
  }

  return {
    fullName,
    email,
    phone,
    location,
    linkedinUrl,
    githubUrl,
    portfolioUrl,
    source: 'extracted' as const,
    needsReview: !fullName || !email,
  };
}

const DATE_RANGE_REGEX =
  /((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}|\d{1,2}\/\d{4}|\d{4})\s*(?:[-–—to]+)\s*(Present|Current|Till\s+Date|Ongoing|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}|\d{1,2}\/\d{4}|\d{4})/i;

function isBulletLine(line: string): boolean {
  return /^[•\-*▪◦–—]\s+/.test(line);
}

function stripBullet(line: string): string {
  return line.replace(/^[•\-*▪◦–—]\s+/, '').trim();
}

function extractEducation(lines: string[]): EducationRecord[] {
  if (lines.length === 0) return [];

  const degreeKeywords =
    /\b(B\.?Tech|B\.?E\.?|B\.?Sc|B\.?Com|B\.?A\.?|M\.?Tech|M\.?E\.?|M\.?Sc|M\.?B\.?A\.?|M\.?C\.?A\.?|B\.?C\.?A\.?|Ph\.?D|Bachelor|Master|Diploma|Post\s*Graduate|Class\s*X(?:II)?|12th|10th|HSC|SSC|Intermediate|High\s*School)\b/i;
  const institutionKeywords =
    /\b(University|Institute|College|School|Academy|IIT|NIT|IIIT|BITS|VIT|SRM|Manipal|Polytechnic)\b/i;

  const blocks: string[][] = [];
  let current: string[] = [];

  for (const line of lines) {
    const startsNew =
      (degreeKeywords.test(line) || institutionKeywords.test(line)) &&
      current.length > 0 &&
      !isBulletLine(line) &&
      (current.some((l) => degreeKeywords.test(l)) || current.length >= 2);

    if (startsNew) {
      blocks.push(current);
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) blocks.push(current);

  const records: EducationRecord[] = [];
  for (const block of blocks) {
    const combined = block.join(' | ');
    const gradeMatch = combined.match(
      /(?:CGPA|GPA|Percentage|Score|Marks)\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?(?:\s*\/\s*[0-9]+(?:\.[0-9]+)?)?%?)|([0-9]+(?:\.[0-9]+)?\s*(?:\/\s*10|\/\s*4|CGPA|%))/i
    );
    const grade = gradeMatch ? (gradeMatch[1] || gradeMatch[2] || '').trim() : '';

    const yearRangeMatch = combined.match(/(\d{4})\s*[-–—to]+\s*(\d{4}|Present|Expected\s*\d{4})/i);
    let startYear = '';
    let graduationYear = '';
    if (yearRangeMatch) {
      startYear = yearRangeMatch[1];
      graduationYear = yearRangeMatch[2].replace(/Expected\s*/i, '').trim();
    } else {
      const singleYear = combined.match(/\b(19\d{2}|20\d{2})\b/);
      if (singleYear) graduationYear = singleYear[1];
    }

    let degree = '';
    let specialization = '';
    let institution = '';

    for (const line of block) {
      const cleanLine = stripBullet(line)
        .replace(DATE_RANGE_REGEX, '')
        .replace(/(?:CGPA|GPA|Percentage)\s*[:\-]?\s*[0-9./%]+/gi, '')
        .trim();

      if (!degree && degreeKeywords.test(line)) {
        const specMatch = cleanLine.match(/\b(?:in|of)\s+([A-Za-z0-9\s&/]+?)(?:,|\||$)/i);
        if (specMatch) {
          specialization = specMatch[1].trim();
        }
        degree = cleanLine.split(/[,|]/)[0].trim();
      } else if (!institution && institutionKeywords.test(line)) {
        institution = cleanLine.split(/\|/)[0].trim();
      }
    }

    if (!institution && block.length > 0) {
      const fallback = stripBullet(block[0]).split(/\|/)[0].trim();
      if (fallback !== degree) institution = fallback;
    }

    if (degree || institution) {
      records.push({
        id: crypto.randomUUID(),
        institution,
        degree,
        specialization,
        startYear,
        graduationYear,
        grade,
        source: 'extracted',
        needsReview: !institution || !degree,
      });
    }
  }

  return records;
}

function extractWorkExperience(lines: string[]): WorkExperienceRecord[] {
  if (lines.length === 0) return [];

  const blocks: string[][] = [];
  let current: string[] = [];

  for (const line of lines) {
    const hasDate = DATE_RANGE_REGEX.test(line);
    if (hasDate && !isBulletLine(line) && current.length > 0) {
      // Check if previous line was just the title/company before the date line
      if (current.length === 1 && !DATE_RANGE_REGEX.test(current[0]) && !isBulletLine(current[0])) {
        current.push(line);
      } else {
        blocks.push(current);
        current = [line];
      }
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) blocks.push(current);

  const records: WorkExperienceRecord[] = [];
  for (const block of blocks) {
    let startDate = '';
    let endDate = '';
    let isCurrent = false;
    let headerLines: string[] = [];
    const responsibilities: string[] = [];
    const achievements: string[] = [];

    for (const line of block) {
      const dateMatch = line.match(DATE_RANGE_REGEX);
      if (dateMatch && !startDate && !isBulletLine(line)) {
        startDate = dateMatch[1].trim();
        endDate = dateMatch[2].trim();
        isCurrent = /^(?:Present|Current|Till\s+Date|Ongoing)$/i.test(endDate);
        const remainder = line.replace(DATE_RANGE_REGEX, '').replace(/[|•·\-–—]+$/, '').trim();
        if (remainder) headerLines.push(remainder);
      } else if (isBulletLine(line)) {
        const text = stripBullet(line);
        if (/\b(awarded|achieved|increased|reduced|improved|saved|won|recognized|top\s+\d+%)\b/i.test(text) && /\d+%?/.test(text)) {
          achievements.push(text);
        } else {
          responsibilities.push(text);
        }
      } else if (headerLines.length < 2) {
        headerLines.push(line);
      } else {
        responsibilities.push(line);
      }
    }

    const headerCombined = headerLines.join(' | ');
    let employmentType = '';
    if (/\bintern(?:ship)?\b/i.test(headerCombined)) employmentType = 'Internship';
    else if (/\bfreelance\b/i.test(headerCombined)) employmentType = 'Freelance';
    else if (/\bcontract\b/i.test(headerCombined)) employmentType = 'Contract';
    else if (/\bpart[\s-]?time\b/i.test(headerCombined)) employmentType = 'Part-time';

    let jobTitle = '';
    let company = '';

    if (headerLines.length >= 2) {
      jobTitle = headerLines[0].split('|')[0].trim();
      company = headerLines[1].split('|')[0].trim();
    } else if (headerLines.length === 1) {
      const parts = headerLines[0].split(/\s+(?:at|@|\||-|–)\s+/i);
      jobTitle = parts[0]?.trim() ?? '';
      company = parts[1]?.trim() ?? '';
    }

    if (jobTitle || company || responsibilities.length > 0) {
      records.push({
        id: crypto.randomUUID(),
        company,
        jobTitle,
        employmentType,
        startDate,
        endDate,
        isCurrent,
        responsibilities,
        achievements,
        source: 'extracted',
        needsReview: !company || !jobTitle,
      });
    }
  }

  return records;
}

const LANGUAGE_SET = new Set([
  'python', 'java', 'javascript', 'typescript', 'c', 'c++', 'c#', 'go', 'golang',
  'rust', 'ruby', 'php', 'swift', 'kotlin', 'scala', 'r', 'matlab', 'sql',
  'html', 'css', 'bash', 'shell', 'dart', 'perl',
]);

const FRAMEWORK_SET = new Set([
  'react', 'react.js', 'reactjs', 'next.js', 'nextjs', 'angular', 'vue', 'vue.js',
  'node.js', 'nodejs', 'express', 'express.js', 'nestjs', 'django', 'flask', 'fastapi',
  'spring', 'spring boot', 'tailwind', 'tailwind css', 'bootstrap', 'redux',
  'graphql', 'rest api', 'docker', 'kubernetes', 'git', 'github', 'aws', 'azure',
  'gcp', 'terraform', 'jenkins', 'ci/cd', 'linux', 'vite', 'flutter', 'react native',
  'tensorflow', 'pytorch', 'scikit-learn', 'pandas', 'numpy', 'langchain',
]);

const DATABASE_SET = new Set([
  'mysql', 'postgresql', 'postgres', 'mongodb', 'sqlite', 'redis', 'oracle',
  'sql server', 'dynamodb', 'firebase', 'firestore', 'cassandra', 'elasticsearch',
  'snowflake', 'bigquery', 'mariadb', 'supabase',
]);

const ANALYTICAL_SET = new Set([
  'excel', 'ms excel', 'power bi', 'tableau', 'looker', 'google analytics',
  'jupyter', 'spss', 'sas', 'stata', 'data visualization', 'etl', 'apache spark',
  'hadoop', 'airflow', 'dbt',
]);

const SOFT_SET = new Set([
  'communication', 'leadership', 'teamwork', 'problem solving', 'problem-solving',
  'time management', 'critical thinking', 'adaptability', 'collaboration',
  'presentation', 'project management', 'agile', 'scrum', 'mentoring',
  'analytical thinking', 'stakeholder management',
]);

function extractSkills(lines: string[]): SkillsData {
  const result: SkillsData = {
    technical: [],
    languages: [],
    frameworks: [],
    databases: [],
    analyticalTools: [],
    soft: [],
    source: 'extracted',
    needsReview: false,
  };

  if (lines.length === 0) return result;

  const seen = new Set<string>();
  const addSkill = (bucket: keyof Omit<SkillsData, 'source' | 'needsReview'>, skill: string) => {
    const clean = skill.trim();
    if (!clean || clean.length > 45) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result[bucket].push(clean);
  };

  for (const rawLine of lines) {
    const line = stripBullet(rawLine);
    const colonIdx = line.indexOf(':');
    let label = '';
    let content = line;

    if (colonIdx > 0 && colonIdx < 35) {
      label = line.slice(0, colonIdx).toLowerCase();
      content = line.slice(colonIdx + 1);
    }

    const tokens = content
      .split(/[,|•·;/]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0 && t.length <= 45);

    for (const token of tokens) {
      const lower = token.toLowerCase();
      if (label.includes('language') || LANGUAGE_SET.has(lower)) {
        addSkill('languages', token);
      } else if (label.includes('database') || DATABASE_SET.has(lower)) {
        addSkill('databases', token);
      } else if (label.includes('analytic') || label.includes('bi') || ANALYTICAL_SET.has(lower)) {
        addSkill('analyticalTools', token);
      } else if (label.includes('soft') || SOFT_SET.has(lower)) {
        addSkill('soft', token);
      } else if (label.includes('framework') || label.includes('tool') || FRAMEWORK_SET.has(lower)) {
        addSkill('frameworks', token);
      } else {
        addSkill('technical', token);
      }
    }
  }

  return result;
}

function extractProjects(lines: string[]): ProjectRecord[] {
  if (lines.length === 0) return [];

  const blocks: string[][] = [];
  let current: string[] = [];

  for (const line of lines) {
    if (!isBulletLine(line) && current.length > 0 && !/^(?:tech(?:nologies)?|tools?|stack|url|link|github)\s*:/i.test(line)) {
      // If previous block already has bullets or description, start a new project
      if (current.some((l) => isBulletLine(l)) || current.length >= 2) {
        blocks.push(current);
        current = [line];
        continue;
      }
    }
    current.push(line);
  }
  if (current.length > 0) blocks.push(current);

  const projects: ProjectRecord[] = [];
  for (const block of blocks) {
    const rawTitleLine = stripBullet(block[0]);
    const urlMatch = block.join(' ').match(/https?:\/\/[^\s,;|)]+/i);
    const url = urlMatch ? normalizeUrl(urlMatch[0]) : '';

    let title = rawTitleLine.replace(/https?:\/\/[^\s,;|)]+/gi, '').split('|')[0].trim();
    const technologies: string[] = [];
    const contributions: string[] = [];
    const descParts: string[] = [];

    // Check if title has inline tech stack after `|` or `-`
    if (rawTitleLine.includes('|')) {
      const parts = rawTitleLine.split('|').map((p) => p.trim());
      title = parts[0];
      for (const p of parts.slice(1)) {
        if (!/^https?:\/\//i.test(p)) {
          p.split(',').forEach((t) => {
            if (t.trim()) technologies.push(t.trim());
          });
        }
      }
    }

    for (const line of block.slice(1)) {
      const clean = stripBullet(line);
      const techMatch = clean.match(/^(?:technologies|tech\s*stack|tools\s*used|built\s*with|stack)\s*[:\-]\s*(.+)$/i);
      if (techMatch) {
        techMatch[1]
          .split(/[,|]+/)
          .map((t) => t.trim())
          .filter(Boolean)
          .forEach((t) => {
            if (!technologies.includes(t)) technologies.push(t);
          });
      } else if (isBulletLine(line)) {
        contributions.push(clean);
      } else if (!/^https?:\/\//i.test(clean)) {
        descParts.push(clean);
      }
    }

    if (title) {
      projects.push({
        id: crypto.randomUUID(),
        title,
        description: descParts.join(' '),
        technologies,
        url,
        contributions,
        source: 'extracted',
        needsReview: contributions.length === 0 && descParts.length === 0,
      });
    }
  }

  return projects;
}

function extractCertifications(lines: string[]): CertificationRecord[] {
  if (lines.length === 0) return [];
  const certs: CertificationRecord[] = [];

  for (const rawLine of lines) {
    const line = stripBullet(rawLine);
    const urlMatch = line.match(/https?:\/\/[^\s,;|)]+/i);
    const credentialUrl = urlMatch ? normalizeUrl(urlMatch[0]) : '';
    const withoutUrl = line.replace(/https?:\/\/[^\s,;|)]+/gi, '').trim();

    const dateMatch = withoutUrl.match(
      /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}|20\d{2}|19\d{2})\b/i
    );
    const issueDate = dateMatch ? dateMatch[1] : '';
    const withoutDate = withoutUrl.replace(issueDate, '').replace(/[()]+/g, '').trim();

    const parts = withoutDate.split(/\s*(?:\||–|-|by)\s+/i).map((p) => p.trim()).filter(Boolean);
    const name = parts[0] ?? withoutDate;
    const issuer = parts[1] ?? '';

    if (name) {
      certs.push({
        id: crypto.randomUUID(),
        name,
        issuer,
        issueDate,
        credentialUrl,
        source: 'extracted',
        needsReview: !issuer,
      });
    }
  }

  return certs;
}

function extractAchievements(lines: string[]): AchievementRecord[] {
  if (lines.length === 0) return [];
  return lines.map((rawLine) => {
    const text = stripBullet(rawLine);
    let category: AchievementRecord['category'] = 'achievement';
    if (/\b(award|prize|winner|finalist|medal|scholarship|hackathon)\b/i.test(text)) {
      category = 'award';
    } else if (/\b(published|paper|journal|conference|ieee|springer)\b/i.test(text)) {
      category = 'publication';
    } else if (/\b(club|volunteer|president|coordinator|sports|nss|ncc|extracurricular)\b/i.test(text)) {
      category = 'extracurricular';
    }
    return {
      id: crypto.randomUUID(),
      title: text.length > 80 ? `${text.slice(0, 77)}...` : text,
      category,
      description: text,
      source: 'extracted',
      needsReview: false,
    };
  });
}

function inferCareerStage(experience: WorkExperienceRecord[], education: EducationRecord[]): CareerStage {
  const nonInternExp = experience.filter((e) => e.employmentType.toLowerCase() !== 'internship');
  if (nonInternExp.length === 0 && experience.length === 0) {
    return education.length > 0 ? 'student_fresher' : 'entry_level';
  }
  if (nonInternExp.length >= 2) {
    return 'experienced_professional';
  }
  if (nonInternExp.length === 1) {
    return 'working_professional';
  }
  return 'entry_level';
}

export async function extractResumeProfile(
  buffer: Buffer,
  mimeType: SupportedResumeType
): Promise<ExtractionResult> {
  const rawText = await extractTextFromDocument(buffer, mimeType);
  const sections = splitIntoSections(rawText);
  const warnings: string[] = [];

  const personalInfo = extractPersonalInfo(sections.header, rawText);
  if (!personalInfo.fullName) warnings.push('Could not confidently detect full name.');
  if (!personalInfo.email) warnings.push('Could not detect an email address.');

  const summaryText = sections.summary.map(stripBullet).join(' ').trim();
  const professionalSummary = {
    summary: summaryText,
    careerObjective: '',
    source: 'extracted' as const,
    needsReview: false,
  };

  const education = extractEducation(sections.education);
  const workExperience = extractWorkExperience(sections.experience);
  const skills = extractSkills(sections.skills);
  const projects = extractProjects(sections.projects);
  const certifications = extractCertifications(sections.certifications);
  const achievements = extractAchievements(sections.achievements);

  const totalExtractedSections =
    (personalInfo.fullName || personalInfo.email ? 1 : 0) +
    (summaryText ? 1 : 0) +
    (education.length > 0 ? 1 : 0) +
    (workExperience.length > 0 ? 1 : 0) +
    (skills.technical.length + skills.languages.length + skills.frameworks.length > 0 ? 1 : 0) +
    (projects.length > 0 ? 1 : 0);

  if (totalExtractedSections <= 1) {
    warnings.push(
      'Unusual resume formatting detected. Some sections may need manual review and completion.'
    );
  }

  const careerStage = inferCareerStage(workExperience, education);

  return {
    rawText,
    warnings,
    profile: {
      careerStage,
      personalInfo,
      professionalSummary,
      education,
      workExperience,
      skills,
      projects,
      certifications,
      achievements,
    },
  };
}
