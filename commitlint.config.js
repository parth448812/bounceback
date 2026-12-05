export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Trailers (Co-Authored-By, URLs) can be long.
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
};
