# Architecture Overview

## 1. Design objectives

Golden Path is designed as an open-source, local-first application delivery tool.

The architecture should:

- Support a CLI first and a VS Code extension later.
- Keep reusable business logic separate from user interfaces.
- Orchestrate established tools instead of reimplementing them.
- Avoid unnecessary services and infrastructure.
- Remain manageable for a small open-source project.

## 2. Current implementation

The current M0 implementation contains two npm workspaces:

```text
Developer
    |
    v
Golden Path CLI
    |
    v
Golden Path Core
```

### CLI — `apps/cli`

Responsibilities:

- CLI entry point.
- Argument parsing using Commander.js.
- Help and version information.
- Terminal-facing behavior.

Currently implemented commands:

- `--help`
- `--version`

### Core — `packages/core`

Responsibilities:

- Shared product-level functionality.
- Reusable domain logic.
- Common errors and types.

Currently implemented exports:

- `PRODUCT_NAME`
- `GoldenPathError`

The core package is intentionally minimal at this stage.

## 3. Target architecture

As functionality grows, the logical architecture is expected to evolve into:

```text
Developer
    |
    +----------------------+
    |                      |
    v                      v
 Golden Path CLI       VS Code Extension
    |                      |
    +----------+-----------+
               |
               v
        Golden Path Core
        - configuration
        - validation
        - workflows
        - state
        - logging
               |
               v
       Capability Modules
        - detection
        - Dockerfile generation
        - image build
        - registry
        - deployment
        - GitOps
        - infrastructure
               |
               v
        External Adapters
        - Docker / BuildKit
        - Docker Compose
        - Kubernetes
        - Git
        - GitOps controller
        - Terraform
        - container registry
```

This is the target architecture, not the current implementation.

Capability modules should be introduced only when their functionality is implemented and a meaningful module boundary exists.

## 4. Workspace responsibilities

### CLI application

The CLI should own:

- Command registration and argument parsing.
- Interactive prompts.
- Human-readable terminal output.
- Structured output modes.
- Process exit codes.

It should delegate application workflows to the core.

### Core package

The core should own:

- Application workflows.
- Configuration validation.
- Domain models and shared types.
- Common error handling.
- Workflow orchestration.

The core should not depend on terminal-specific presentation.

### Future VS Code extension

The extension should reuse the CLI/core functionality.

The initial editor integration is expected to invoke the CLI and consume structured output rather than duplicate business logic.

A separate local service or IPC layer is not required for the initial implementation.

## 5. External tool adapters

Future integrations with Docker, Terraform, Git, Kubernetes, and other external tools should be isolated behind adapters.

Adapters should:

- Validate input before invoking external processes.
- Prefer argument arrays over shell-string interpolation.
- Capture process exit codes and useful output.
- Handle errors and cancellation explicitly.
- Avoid logging credentials or secret values.
- Make destructive behavior explicit.

Adapters should expose clear interfaces to the core rather than spreading external tool invocation throughout the application.

## 6. Local-first architecture

Normal local workflows should not require a Golden Path-hosted service.

Avoid introducing a database, message broker, remote API, or microservice architecture unless a concrete requirement justifies it.

Any local state introduced by future capabilities must have a documented lifecycle.

## 7. Deployment architecture

Docker Compose will provide a straightforward local deployment path.

Kubernetes deployments will support GitOps workflows:

1. Build the application image.
2. Make the image available to the target cluster.
3. Update Git-managed desired state.
4. Let the GitOps controller reconcile the cluster.
5. Display deployment health and synchronization status.

The GitOps controller has not yet been selected.

Terraform will be used for ephemeral cloud infrastructure in a later milestone. Cloud resource creation and destruction must be explicit and verifiable.

## 8. Technology decisions

Accepted initial choices:

- TypeScript and Node.js.
- npm workspaces.
- Commander.js for the CLI.
- Vitest for tests.
- ESLint for JavaScript/configuration linting.
- Prettier for formatting.
- GitHub Actions for CI.

Pending choices include:

- Kind versus k3d.
- Argo CD versus Flux.
- Initial cloud provider.
- Registry credential storage.
- Future package boundaries.

See `docs/adr/` for recorded decisions.

## 9. Evolution principles

- Introduce abstractions only when they solve a real problem.
- Keep package boundaries aligned with responsibilities.
- Avoid duplicating business logic.
- Prefer existing, maintained tools.
- Keep local workflows independent of hosted Golden Path infrastructure.
- Document meaningful architecture changes through ADRs.
