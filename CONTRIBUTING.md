# Contributing to Golden Path

Thank you for your interest in contributing to Golden Path.

Golden Path is an open-source project being developed incrementally. Contributions should help deliver the project roadmap while keeping the architecture maintainable and understandable.

## Before starting

- Review the README and project roadmap.
- Check existing GitHub issues before opening a new one.
- Discuss substantial changes in an issue before implementation.
- Keep contributions focused on one problem or feature.

## Development prerequisites

- Git
- Node.js 24 or later
- npm

Node.js 26 is the preferred development version.

See [Local Development Setup](docs/development/LOCAL_SETUP.md) for installation and setup instructions.

## Development workflow

1. Synchronize your local `main` branch.
2. Create a feature branch.
3. Implement the smallest complete change.
4. Add or update automated tests.
5. Update documentation when behavior or configuration changes.
6. Run the local quality checks.
7. Commit and push your changes.
8. Open a pull request against `main`.

Recommended branch naming:

- `feat/` — New functionality
- `fix/` — Bug fixes
- `docs/` — Documentation
- `chore/` — Maintenance
- `ci/` — CI/CD changes
- `refactor/` — Internal restructuring

## Quality checks

Run these commands before opening a pull request:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test
```

The test command also builds the TypeScript workspaces.

To format your changes:

```bash
npm run format
```

## Coding conventions

- Use TypeScript for application and shared core code.
- Keep CLI argument parsing and terminal presentation inside the CLI application.
- Keep reusable business logic inside the core or an appropriate capability package.
- Use explicit types and follow the shared TypeScript configuration.
- Prefer small functions and focused modules.
- Use meaningful names and actionable error messages.
- Avoid unnecessary abstractions and speculative packages.
- Add tests for new behavior and bug fixes.
- Update documentation when introducing user-visible behavior.

## External tools and security

When integrating external tools:

- Validate inputs before invoking processes.
- Prefer argument arrays over interpolated shell commands.
- Handle process failures and exit codes explicitly.
- Never log credentials or secret values.
- Do not silently overwrite user-authored files.
- Make destructive operations explicit and require appropriate confirmation.

## Pull requests

Use the repository's pull request template.

Every pull request should:

- Have a clear, descriptive title.
- Explain the problem and proposed solution.
- Link the related GitHub issue.
- Include relevant implementation details.
- Report the exact validation performed.
- Identify known limitations or follow-up work.

Use `Closes #123` when the pull request fully resolves an issue.

Do not mark validation checkboxes as complete unless those checks have actually passed.

Keep pull requests focused and avoid unrelated formatting or refactoring changes.

## Documentation

Architecture and technology decisions should be recorded in `docs/adr/`.

Use sequential ADR filenames:

```text
docs/adr/0001-short-title.md
docs/adr/0002-short-title.md
```

Unresolved technology choices should be explicitly marked as proposed or pending.

## Questions and support

For bugs, feature requests, or design discussions, open an issue in the Golden Path GitHub repository.

Thank you for helping improve Golden Path!
