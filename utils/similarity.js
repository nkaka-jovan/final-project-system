const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'using',
  'system', 'application', 'web', 'project', 'based', 'smart', 'management',
  'portal', 'platform', 'musanze', 'student', 'students', 'college',
]);

/**
 * Extracts meaningful lowercase keywords from text.
 */
function tokenize(text = '') {
  return new Set(
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 2 && !STOP_WORDS.has(word))
  );
}

/**
 * Finds existing projects whose title/problems/solutions overlap with the candidate text.
 * Returns matches sorted by highest similarity percentage.
 */
function findSimilarProjects(candidateText, existingProjects, excludeProjectCode = null) {
  const candidateTokens = tokenize(candidateText);
  if (candidateTokens.size === 0) return [];

  const matches = [];

  for (const project of existingProjects) {
    if (excludeProjectCode && project.ProjectCode === excludeProjectCode) continue;

    const projectText = `${project.ProjectName} ${project.ProjectProblems} ${project.ProjectSolutions}`;
    const projectTokens = tokenize(projectText);
    if (projectTokens.size === 0) continue;

    let overlap = 0;
    for (const token of candidateTokens) {
      if (projectTokens.has(token)) overlap += 1;
    }

    if (overlap === 0) continue;

    const unionSize = new Set([...candidateTokens, ...projectTokens]).size;
    const score = Math.round((overlap / unionSize) * 100);

    // Also flag if title shares 2+ meaningful words directly
    const titleTokens = tokenize(project.ProjectName);
    let titleOverlap = 0;
    for (const token of candidateTokens) {
      if (titleTokens.has(token)) titleOverlap += 1;
    }

    if (score >= 15 || titleOverlap >= 2) {
      matches.push({
        ...project,
        similarityScore: Math.min(99, Math.max(score, titleOverlap * 25)),
      });
    }
  }

  return matches.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, 5);
}

module.exports = { findSimilarProjects };
