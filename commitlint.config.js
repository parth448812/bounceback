export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Subjects start with catalog IDs such as `AIMT-01..04` (CLAUDE.md), which look upper-case.
    'subject-case': [0],
    // Trailers (Co-Authored-By, URLs) can be long.
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
};
