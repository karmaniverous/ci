# Changelog

All notable changes to this project will be documented in this file.

## [1.3.0] - 2026-12-23

### 🚀 Features

- Test one Node version per major, and run in full once per release

### 🐛 Bug Fixes

- Run in full when a push could have brought tags with no run
- Give up on a GitHub that never answers

### ⚙️ Chores

- Update repo-tools to 0.3.0

### 💼 Other

- Updated dependency

## [1.2.0] - 2026-12-23

### 🚀 Features

- Run Linux jobs on Ubuntu 24.04, and let a caller name another

### 📚 Documentation

- Use the shared Ubuntu version in the examples, and test the actions on it
- Require every action-test job

### 💼 Other

- Updated dependency

## [1.1.0] - 2026-12-23

### 🚀 Features

- Give the pack check a token for GitHub Packages

### 🐛 Bug Fixes

- Close what the review found
- Leave npm's config alone when the pack check gets no token

### 📚 Documentation

- A guide to using the actions from another repo or organization
- Fix what the review found
- Correct what the second review found

### ⚙️ Chores

- Install repo-tools from npm

### 💼 Other

- Updated dependencies

## [1.0.0] - 2026-12-22

### 🚀 Features

- Add Detect, Scan and the self-test
- Add the Checks, Pack, Extra checks, Docs, Publish Docs and Result jobs
- Deploy actions for environments, waiting and superseded runs
- Release config, and a command that moves the major tag
- Release with npm run release, as every other repo does
- [**breaking**] The caller lists the commands CI runs

### 🐛 Bug Fixes

- Retry tool downloads and add a log that carries no workflow commands
- Scan what a merge commit changed itself
- Audit a copy of the manifests, so no .npmrc can turn the audit off
- Report a missing Node version beside other errors, and refuse a floor of 0.0.0
- Pin the SHA-256 of TruffleHog and actionlint in the repo
- Scan merges by object id, in one TruffleHog run
- Audit npm-shrinkwrap.json when there is one
- Scan each merge on its own, so an earlier one hides nothing
- Give the merge scan its own object format, whatever git defaults to
- Leave npm-shrinkwrap.json out of the secret scan, as the README says
- Outrank a token line in the repo's .npmrc, and refuse a docs site left from before
- Name the site's artifact per attempt, and let READ_PACKAGES_TOKEN install private packages
- Give each count of the deploy gate a minute at most
- A command given up on can't keep the action running
- Don't warn about the caller file, or this repo's own workflow
- Push only the major tag, at the commit origin has for the release
- Let a version follow release:pre, and keep v1 out of the changelog
- Let Detect refuse missing commands, and fail when they are lost
- Use Git's Bash on Windows, not WSL's

### 📚 Documentation

- Standardize README footer
- Describe the merge scan, trufflehog:ignore and the audit's registry
- Say how private packages, tags pushed together and this repo's checks work
- Say when the packages token is missing, and keep the site for a week
- Say which callers pass the packages token by name
- Say what the superseded check and the concurrency group leave out
- Say what checking every attempt costs
- How to adopt ci, what a major version protects and how to release
- Correct the adoption and release steps after review

### 🧪 Testing

- Cover the decisions a mutation check found untested
- Give every git command in the scan check an identity
- Use a file name Windows allows
- Run the new actions on repos made for them, on both OSes
- Prove a private repo packs nothing and .nvmrc picks the one Node version
- Prove each command starts in the same directory
- Prove every install gets the packages token, and that npm uses it
- Cover what the mutation check found untested
- Allow slow runners 30 seconds a test
- A third attempt is checked too
- A command given up on is stopped
- Write the same git object once at a time
- Check that only Windows looks for Git's Bash
- Prove that Bash ran before the deploy gate's command failed

### ⚙️ Chores

- Take the newer repo-tools build
- Take the newer repo-tools build

### 💼 Other

- Initial commit
- Added .env template
