# Local Development Setup

This guide explains how to set up Golden Path for local development.

## 1. Prerequisites

Install the following:

| Tool    | Requirement               | Purpose            |
| ------- | ------------------------- | ------------------ |
| Git     | Current supported version | Source control     |
| Node.js | 24 or later               | JavaScript runtime |
| npm     | Included with Node.js     | Package manager    |
| VS Code | Optional                  | Recommended editor |

Node.js 26 is the preferred development version. The repository records this in `.nvmrc`.

Docker is not required for the current M0 development work.

## 2. Clone the repository

```bash
git clone https://github.com/SameerBramhecha/golden-path.git
cd golden-path
```

## 3. Verify the environment

```bash
node --version
npm --version
git --version
```

Ensure Node.js is version 24 or later.

## 4. Install dependencies

From the repository root:

```bash
npm ci
```

Use `npm ci` for a clean, reproducible installation based on `package-lock.json`.

When adding or updating dependencies, use `npm install` and commit the updated lockfile.

## 5. Understand the workspace

```text
golden-path/
├── apps/
│   └── cli/
│       ├── src/
│       ├── test/
│       ├── package.json
│       └── tsconfig.json
├── packages/
│   └── core/
│       ├── src/
│       ├── package.json
│       └── tsconfig.json
├── docs/
├── .github/
│   └── workflows/
├── package.json
├── package-lock.json
├── tsconfig.json
└── tsconfig.base.json
```

The repository uses npm workspaces.

- `apps/cli` contains CLI-specific functionality.
- `packages/core` contains shared functionality.

New packages should be introduced only when a real responsibility requires a separate boundary.

## 6. Build the project

```bash
npm run build
```

## 7. Run type checking

```bash
npm run typecheck
```

## 8. Run quality checks

```bash
npm run format:check
npm run lint
```

To format files:

```bash
npm run format
```

To automatically fix supported ESLint issues:

```bash
npm run lint:fix
```

## 9. Run automated tests

```bash
npm run test
```

This command builds the TypeScript workspaces before executing Vitest.

For watch mode:

```bash
npm run test:watch
```

## 10. Run the CLI

Display help:

```bash
npm exec -- golden-path -- --help
```

Display the current version:

```bash
npm exec -- golden-path -- --version
```

## 11. Common development workflow

Before starting work:

```bash
git switch main
git pull --ff-only origin main
git switch -c feat/your-feature-name
```

After making changes, run:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test
```

Check your changes:

```bash
git status
git diff
```

Commit and push:

```bash
git add .
git commit -m "feat: describe your change"
git push -u origin feat/your-feature-name
```

Then open a pull request against `main`.

## 12. Continuous integration

GitHub Actions automatically runs the project quality checks for pull requests targeting `main` and pushes to `main`.

The current workflow tests Node.js 24 and 26.

See `.github/workflows/ci.yml`.

## 13. Current development limitations

Golden Path is in early development.

The current CLI supports help and version information only.

Application detection, Dockerfile generation, image building, registry publishing, deployments, GitOps, and cloud infrastructure workflows are not implemented yet.
