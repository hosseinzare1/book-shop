// Conventional Commits: <type>(<scope>): <subject>
// Example: feat(order): add outbox relay
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      [
        // services & apps
        'user', 'product', 'order', 'payment', 'notification', 'web',
        // contracts & platform
        'proto', 'api', 'infra', 'compose', 'gateway', 'k8s', 'cloud', 'monitoring',
        // repo-level
        'repo', 'ci', 'deps', 'deps-dev', 'docs', 'adr', 'roadmap', 'scripts', 'tests', 'load',
      ],
    ],
    // Dependabot bodies and co-author trailers produce long lines.
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
};
