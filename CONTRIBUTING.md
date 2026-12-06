# Contributing to ReviewRadar AI

Thank you for contributing to ReviewRadar AI!

## Development Workflow

1. Fork or branch from `main` using a descriptive branch name (`feat/...`, `fix/...`, `docs/...`, `chore/...`).
2. Install dependencies and run the baseline checks:
   ```bash
   npm ci
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```
3. Follow [Conventional Commits](https://www.conventionalcommits.org/) for commit messages (`feat:`, `fix:`, `docs:`, `chore:`, `ci:`, `test:`).
4. Never commit `.env`, API keys, or real third-party scraped user data.
5. Open a Pull Request against `main` using the PR template and ensure all CI checks pass.
