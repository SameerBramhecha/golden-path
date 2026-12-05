# ADR 0002: Commander.js for the CLI

- Status: Accepted
- Date: 2026-12-05

## Context

Golden Path requires a command-line interface that will eventually support multiple application development and deployment workflows.

The CLI needs argument parsing, command registration, help generation, version reporting, and a maintainable command structure.

## Decision

Use Commander.js as the CLI command framework.

Keep command registration and terminal presentation in `apps/cli`. Reusable application workflows should be implemented in the core package and invoked by CLI commands.

## Consequences

Positive:

- Provides standard help and version handling.
- Supports a structured command and subcommand hierarchy.
- Keeps command parsing separate from business logic.
- Reduces the amount of custom CLI infrastructure.

Trade-offs:

- Commander.js becomes a direct dependency of the CLI package.
- Command handlers must avoid accumulating business logic.

## Revisit when

A concrete requirement or limitation makes Commander.js unsuitable for the CLI.
