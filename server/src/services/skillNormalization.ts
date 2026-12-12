const SKILL_ALIASES: Record<string, string> = {
  postgres: 'postgresql',
  postgresql: 'postgresql',
  nodejs: 'node.js',
  'node.js': 'node.js',
  reactjs: 'react',
  'react.js': 'react',
  nextjs: 'next.js',
  'next.js': 'next.js',
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  oop: 'object-oriented programming',
  'object oriented programming': 'object-oriented programming',
  'object-oriented programming': 'object-oriented programming',
  powerbi: 'power bi',
  'power bi': 'power bi',
  ml: 'machine learning',
  'machine learning': 'machine learning',
  dl: 'deep learning',
  'deep learning': 'deep learning',
  'rest apis': 'rest api',
  restful: 'rest api',
  'rest api': 'rest api',
  dbms: 'sql',
  'sql_databases': 'sql',
  'web_development': 'web development',
  'data_science_ml': 'machine learning',
};

/**
 * Canonical skill normalization shared across evidence extraction, matching, and snapshots.
 */
export function normalizeSkillKey(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return SKILL_ALIASES[cleaned] ?? cleaned;
}

export const KNOWN_TECH_SKILLS: string[] = [
  'Python', 'Java', 'JavaScript', 'TypeScript', 'C++', 'C#', 'Go', 'SQL', 'NoSQL',
  'React', 'Angular', 'Vue', 'Next.js', 'Node.js', 'Express', 'Django', 'Flask', 'FastAPI',
  'Spring Boot', 'HTML', 'CSS', 'Tailwind CSS', 'REST API', 'GraphQL',
  'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'SQLite', 'DynamoDB', 'Oracle',
  'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Terraform', 'CI/CD', 'Git', 'Linux',
  'Excel', 'Power BI', 'Tableau', 'Looker', 'Pandas', 'NumPy', 'Scikit-learn',
  'TensorFlow', 'PyTorch', 'Machine Learning', 'Deep Learning', 'NLP', 'Data Visualization',
  'Data Analysis', 'Statistics', 'ETL', 'Apache Spark', 'Airflow',
  'Communication', 'Problem Solving', 'Leadership', 'Agile', 'Scrum', 'System Design',
  'Object-Oriented Programming', 'Data Structures', 'Algorithms', 'Unit Testing',
];

export const RELATED_SKILL_GROUPS: string[][] = [
  ['postgresql', 'mysql', 'sql', 'sqlite', 'oracle', 'mongodb'],
  ['react', 'next.js', 'vue', 'angular', 'javascript', 'typescript'],
  ['node.js', 'express', 'python', 'django', 'flask', 'fastapi', 'java', 'spring boot'],
  ['power bi', 'tableau', 'looker', 'excel', 'data visualization'],
  ['aws', 'azure', 'gcp', 'docker', 'kubernetes'],
];

const CATEGORY_TO_CANONICAL_SKILLS: Record<string, Array<{ key: string; display: string }>> = {
  sql_databases: [{ key: 'sql', display: 'SQL' }],
  dsa: [
    { key: 'data structures', display: 'Data Structures' },
    { key: 'algorithms', display: 'Algorithms' },
  ],
  oop: [{ key: 'object-oriented programming', display: 'Object-Oriented Programming' }],
  programming: [{ key: 'programming fundamentals', display: 'Programming Fundamentals' }],
  web_development: [
    { key: 'html', display: 'HTML' },
    { key: 'css', display: 'CSS' },
    { key: 'javascript', display: 'JavaScript' },
    { key: 'react', display: 'React' },
  ],
  data_science_ml: [
    { key: 'python', display: 'Python' },
    { key: 'machine learning', display: 'Machine Learning' },
    { key: 'data analysis', display: 'Data Analysis' },
  ],
  operating_systems: [{ key: 'operating systems', display: 'Operating Systems' }],
  computer_networks: [{ key: 'computer networks', display: 'Computer Networks' }],
  aptitude: [{ key: 'quantitative aptitude', display: 'Quantitative Aptitude' }],
  logical_reasoning: [{ key: 'logical reasoning', display: 'Logical Reasoning' }],
  verbal_ability: [{ key: 'communication', display: 'Communication' }],
};

export const ROLE_SKILL_BENCHMARKS: Record<string, string[]> = {
  'Data Analyst': ['SQL', 'Excel', 'Power BI', 'Python', 'Data Visualization', 'Statistics'],
  'Data Scientist': ['Python', 'SQL', 'Machine Learning', 'Statistics', 'Pandas', 'Scikit-learn'],
  'Software Developer': ['JavaScript', 'TypeScript', 'Python', 'SQL', 'Git', 'Data Structures', 'Algorithms'],
  'Frontend Developer': ['HTML', 'CSS', 'JavaScript', 'TypeScript', 'React', 'REST API'],
  'Backend Developer': ['Node.js', 'Python', 'SQL', 'PostgreSQL', 'REST API', 'Docker'],
  'Business Analyst': ['SQL', 'Excel', 'Power BI', 'Communication', 'Data Analysis'],
  'Product Analyst': ['SQL', 'Python', 'Data Visualization', 'Statistics', 'A/B Testing'],
  'Machine Learning Engineer': ['Python', 'Machine Learning', 'Deep Learning', 'PyTorch', 'Docker', 'SQL'],
};

export function mapAssessmentCategoryToSkills(
  category: string
): Array<{ key: string; display: string }> {
  return CATEGORY_TO_CANONICAL_SKILLS[category] ?? [{ key: normalizeSkillKey(category), display: category }];
}
