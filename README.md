# Golden Path

**An open-source developer tool for simplifying application builds and deployments.**

Golden Path aims to make application building and deployment easier by bringing workflows into a single command-line tool and, eventually, a code editor extension.

It orchestrates established developer tools rather than reinventing them.

> **Project status:** Early development. Golden Path currently provides an initial CLI foundation. Application detection, containerization, image publishing, and deployment are planned capabilities.

## Vision

Golden Path aims to help developers:

- Detect application languages and frameworks.
- Generate or reuse Dockerfiles.
- Build and publish container images.
- Deploy applications locally and to Kubernetes.
- Manage Kubernetes deployments through GitOps.
- Provision temporary cloud environments and clean them up safely.

## Initial application targets

The initial application families planned for support are:

- Java (Maven and Gradle)
- .NET
- React
- Node.js
- Python

These are planned targets, not currently supported detection capabilities.

## Project principles

- **Open source first:** Prefer established open-source technologies.
- **Local first:** Normal local workflows should not require a Golden Path-hosted service.
- **CLI first:** Build a reliable CLI before the VS Code extension.
- **Shared core:** Reuse business logic across the CLI and future editor extension.
- **Developer control:** Generated files should be reviewable, and destructive actions explicit.
- **Incremental development:** Deliver usable functionality milestone by milestone.

## Current implementation

The current implementation includes:

- TypeScript monorepo using npm workspaces.
- A CLI application using Commander.js.
- A shared core package.
- `golden-path --help`.
- `golden-path --version`.
- ESLint, Prettier, and Vitest.
- GitHub Actions CI.

## Getting started

### Prerequisites

- Git
- Node.js 24 or later
- npm

Node.js 26 is the preferred development version, as specified in `.nvmrc`.

### Clone the repository

```bash
git clone https://github.com/SameerBramhecha/golden-path.git
cd golden-path
```

### Install dependencies

```bash
npm ci
```

### Run the CLI

```bash
npm exec -- golden-path -- --help
npm exec -- golden-path -- --version
```

## Development commands

Run these commands from the repository root.

| Command                | Purpose                                 |
| ---------------------- | --------------------------------------- |
| `npm run build`        | Compile all TypeScript workspaces       |
| `npm run clean`        | Remove TypeScript build outputs         |
| `npm run typecheck`    | Check TypeScript projects               |
| `npm run lint`         | Run ESLint                              |
| `npm run lint:fix`     | Automatically fix supported lint issues |
| `npm run format`       | Format project files                    |
| `npm run format:check` | Verify formatting                       |
| `npm run test`         | Build and execute Vitest tests          |
| `npm run test:watch`   | Run Vitest in watch mode                |

See [Local Development Setup](docs/development/LOCAL_SETUP.md) for detailed instructions.

## Architecture

Golden Path uses a TypeScript monorepo with two initial workspaces:

- `apps/cli` — command-line interface.
- `packages/core` — shared application logic and domain functionality.

See [Architecture Overview](docs/architecture/OVERVIEW.md) and [Architecture Decision Records](docs/adr/).

## Roadmap

| Milestone | Focus                                      |
| --------- | ------------------------------------------ |
| M0        | Project foundation                         |
| M1        | Application detection and containerization |
| M2        | Build and publish                          |
| M3        | CLI workflows                              |
| M4        | Local deployment, GitOps, and VS Code      |
| M5        | Ephemeral cloud deployment                 |
| M6        | Security and maturity                      |

See the [Complete Project Plan](docs/roadmap/PROJECT_PLAN.md).

## Contributing

Contributions, bug reports, and feature suggestions are welcome.

Read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting changes.

## License

Licensed under the Apache License 2.0. See [LICENSE](LICENSE).
