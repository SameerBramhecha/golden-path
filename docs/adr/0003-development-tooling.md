# ADR 0003: Development quality and testing toolchain

- Status: Accepted
- Date: 2026-12-05

## Context

Golden Path needs consistent formatting, automated tests, static analysis, and reproducible development checks.

The project should use a small set of tools that can run locally and in GitHub Actions.

## Decision

Use the following development toolchain:

| Responsibility                | Tool           |
| ----------------------------- | -------------- |
| Type checking and compilation | TypeScript     |
| JavaScript linting            | ESLint         |
| Formatting                    | Prettier       |
| Unit testing                  | Vitest         |
| Continuous integration        | GitHub Actions |

Use npm scripts at the repository root as the standard entry points for development checks.

## Current TypeScript linting limitation

The current ESLint configuration excludes TypeScript files. TypeScript correctness is checked using the strict TypeScript compiler configuration.

This limitation should be revisited when the TypeScript ESLint parser officially supports the project's compiler version.

## Consequences

- Developers use consistent commands across the repository.
- Automated tests run through Vitest.
- CI can reuse the same commands used locally.
- Formatting and linting failures can be detected before changes are merged.

## Revisit when

Tool compatibility, project size, or development requirements justify changing the quality toolchain.
