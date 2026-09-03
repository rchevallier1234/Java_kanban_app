# CI/CD Pipeline

This document describes the **Continuous Integration and Continuous Deployment (CI/CD) pipeline** for the project. The pipeline ensures code quality, security, and reliability before any merge or deployment.

---

## 📌 Table of Contents

- [CI/CD Pipeline](#cicd-pipeline)
  - [📌 Table of Contents](#-table-of-contents)
  - [🎯 Overview](#-overview)
  - [🚀 Pipeline Stages](#-pipeline-stages)
  - [🔍 Detailed Breakdown](#-detailed-breakdown)
    - [1. Build / Installation](#1-build--installation)
      - [Key Checks:](#key-checks)
      - [Example (GitHub Actions):](#example-github-actions)
      - [Why?](#why)
    - [2. Automated Testing](#2-automated-testing)
      - [Key Checks:](#key-checks-1)
      - [Example:](#example)
      - [Jest Configuration (Recommended):](#jest-configuration-recommended)
      - [Why?](#why-1)
    - [3. Code Quality \& Consistency](#3-code-quality--consistency)
      - [Key Checks:](#key-checks-2)
      - [Example:](#example-1)
      - [Why?](#why-2)
    - [4. Security Checks](#4-security-checks)
      - [Key Checks:](#key-checks-3)
      - [Why?](#why-3)
    - [5. Environment \& Configuration](#5-environment--configuration)
      - [Key Checks:](#key-checks-4)
      - [Example (GitHub Actions):](#example-github-actions-1)
      - [Why?](#why-4)
    - [6. Pipeline Performance](#6-pipeline-performance)
      - [Key Optimizations:](#key-optimizations)
      - [Why?](#why-5)
    - [7. Deployment (CD)](#7-deployment-cd)
      - [Key Steps:](#key-steps)
      - [Why?](#why-6)
    - [8. Notifications \& Visibility](#8-notifications--visibility)
      - [Key Features:](#key-features)
      - [Why?](#why-7)
  - [📋 Example Workflow](#-example-workflow)
  - [📁 Configuration Files](#-configuration-files)
  - [🏆 Best Practices](#-best-practices)
  - [🔗 Related Documentation](#-related-documentation)

---

## 🎯 Overview

The CI/CD pipeline for this project is designed to:
- **Catch errors early** (linting, tests, security audits)
- **Enforce standards** (code quality, test coverage, security)
- **Automate deployments** (Docker builds, health checks, rollbacks)
- **Provide visibility** (status badges, failure alerts)

The pipeline runs **on every push and pull request** to the `main` and `develop` branches, ensuring only validated code is merged.

---

## 🚀 Pipeline Stages

The pipeline executes the following stages **in order**:

1. **Installation** → `npm ci` (clean install from `package-lock.json`)
2. **Linting** → `npm run lint` (ESLint)
3. **Testing** → `npm test -- --coverage` (Jest with coverage threshold)
4. **Security Audit** → `npm audit --audit-level=high` (block on high/critical vulnerabilities)
5. **Docker Build** → (if applicable) Build and push a Docker image
6. **Deployment** → Deploy to staging/production with smoke tests
7. **Notifications** → Alert on failure (Slack, GitHub checks)

> ❌ **Pipeline fails fast**: If any stage fails, the entire pipeline stops, and the PR cannot be merged.

---

## 🔍 Detailed Breakdown

---

### 1. Build / Installation

**Goal**: Ensure dependencies install correctly and the project builds without errors.

#### Key Checks:
- **`npm ci`** (instead of `npm install`):
  - Uses the **exact versions** from `package-lock.json` for reproducibility.
  - Fails if `package-lock.json` is out of sync with `package.json`.
  - Caches `node_modules` for faster subsequent runs.

#### Example (GitHub Actions):
```yaml
- name: Install dependencies
  run: npm ci
  env:
    NODE_ENV: ci
```

#### Why?
- `npm install` may update dependencies, leading to inconsistent builds.
- `npm ci` is **deterministic** and optimized for CI.

---

### 2. Automated Testing

**Goal**: Ensure all tests pass and code coverage meets the minimum threshold.

#### Key Checks:
- **Unit Tests** (Jest):
  - Run all tests in `spec/` with `npm test`.
  - Fail the pipeline if any test fails.
- **Integration Tests**:
  - Test Express routes with `supertest` (e.g., `POST /items`, `GET /items/:id`).
  - Mock external dependencies (e.g., database) for isolation.
- **Coverage Threshold**:
  - Enforce a **minimum 80% code coverage** (adjustable in `jest.config.js`).
  - Fail the pipeline if coverage drops below the threshold.

#### Example:
```yaml
- name: Run tests with coverage
  run: npm test -- --coverage --watchAll=false
```

#### Jest Configuration (Recommended):
```javascript
// jest.config.js
module.exports = {
  coverageThreshold: {
    global: {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
  },
};
```

#### Why?
- **No code ships without tests** (as per [TESTING.md](./TESTING.md)).
- Coverage thresholds prevent untested code from being merged.

---

### 3. Code Quality & Consistency

**Goal**: Enforce consistent code style and catch potential bugs early.

#### Key Checks:
- **Linting (ESLint)**:
  - Run `npm run lint` to check for stylistic and logical errors.
  - Example rules: No unused variables, proper error handling, consistent naming.
- **Formatting (Prettier)**:
  - Optional: Add a `prettier-check` script to verify formatting without modifying files.
  - Example: `npx prettier --check .`

#### Example:
```yaml
- name: Lint code
  run: npm run lint
```

#### Why?
- Avoids debates in PR reviews about style.
- Catches common bugs (e.g., unused variables, unreachable code).

---

### 4. Security Checks

**Goal**: Prevent vulnerabilities and secrets from being exposed.

#### Key Checks:
- **Dependency Audit (`npm audit`)**:
  - Run `npm audit --audit-level=high` to block **high/critical** vulnerabilities.
  - Fail the pipeline if any are found (currently **19 vulnerabilities** in the project).
  - Example:
    ```yaml
    - name: Audit dependencies
      run: npm audit --audit-level=high
    ```
- **Secret Scanning (Optional)**:
  - Use tools like **Gitleaks** or **TruffleHog** to detect accidentally committed secrets (API keys, tokens).
  - Example:
    ```yaml
    - name: Scan for secrets
      uses: gitleaks/gitleaks-action@v2
      env:
        GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
    ```
- **License Compliance (Optional)**:
  - Check for incompatible licenses in dependencies (e.g., GPL in a MIT-licensed project).

#### Why?
- **Security is non-negotiable**: High/critical vulnerabilities should **block merges**.
- Secrets in code can lead to **data breaches**.

---

### 5. Environment & Configuration

**Goal**: Ensure no hardcoded values or secrets leak into the codebase.

#### Key Checks:
- **Hardcoded Paths**:
  - The pipeline should fail if absolute paths (e.g., `/etc/todos`) are hardcoded.
  - Use environment variables or configurable paths instead.
- **Environment Variables**:
  - Ensure sensitive values (e.g., `MYSQL_PASSWORD`) are **never hardcoded** or logged.
  - Use GitHub Secrets for CI/CD variables.

#### Example (GitHub Actions):
```yaml
- name: Run with environment variables
  run: npm test
  env:
    MYSQL_HOST: ${{ secrets.MYSQL_HOST }}
    MYSQL_USER: ${{ secrets.MYSQL_USER }}
    MYSQL_PASSWORD: ${{ secrets.MYSQL_PASSWORD }}
    MYSQL_DATABASE: ${{ secrets.MYSQL_DATABASE }}
```

#### Why?
- Hardcoded paths/configs **break portability** and can cause failures in different environments.
- Secrets in logs or code are a **security risk**.

---

### 6. Pipeline Performance

**Goal**: Optimize the pipeline to run as fast as possible.

#### Key Optimizations:
- **Dependency Caching**:
  - Cache `node_modules` to avoid reinstalling dependencies on every run.
  - Example (GitHub Actions):
    ```yaml
    - name: Cache node_modules
      uses: actions/cache@v3
      with:
        path: node_modules
        key: ${{ runner.os }}-node-${{ hashFiles('package-lock.json') }}
    ```
- **Parallel Jobs**:
  - Run independent jobs in parallel (e.g., linting, testing, security audits).
  - Example:
    ```yaml
    jobs:
      lint:
        runs-on: ubuntu-latest
        steps:
          - uses: actions/checkout@v4
          - run: npm ci
          - run: npm run lint
      test:
        runs-on: ubuntu-latest
        steps:
          - uses: actions/checkout@v4
          - run: npm ci
          - run: npm test
    ```

#### Why?
- Faster pipelines = **faster feedback** for developers.
- Caching reduces **CI costs** (fewer API calls, less compute time).

---

### 7. Deployment (CD)

**Goal**: Automate deployments with safety checks.

#### Key Steps:
1. **Docker Build (Optional)**:
   - Build a Docker image from the `Dockerfile` (if the project is containerized).
   - Push the image to a registry (e.g., GitHub Container Registry, Docker Hub).
   - Example:
     ```yaml
     - name: Build Docker image
       run: docker build -t app:latest .
     - name: Push to registry
       run: docker push app:latest
     ```
2. **Smoke Tests**:
   - After deployment, verify the app is healthy (e.g., `GET /health` returns `200 OK`).
   - Example:
     ```yaml
     - name: Smoke test
       run: curl -f http://localhost:3000/health
     ```
3. **Rollback Strategy**:
   - If deployment fails, automatically roll back to the previous stable version.
   - Example: Use Kubernetes rollback or Docker tagging.
4. **Environment Separation**:
   - Deploy to **staging** first, then **production** after manual approval.
   - Example:
     ```yaml
     deploy_staging:
       environment: staging
     deploy_production:
       environment: production
       needs: deploy_staging
     ```

#### Why?
- **Zero-downtime deployments** are critical for production.
- **Smoke tests** catch deployment issues early.
- **Rollbacks** minimize downtime if something goes wrong.

---

### 8. Notifications & Visibility

**Goal**: Keep the team informed about pipeline status.

#### Key Features:
- **GitHub Checks**:
  - Each stage (lint, test, audit) appears as a **required check** on PRs.
  - PRs **cannot be merged** until all checks pass.
- **Status Badges**:
  - Add badges to the `README.md` to show pipeline status (e.g., `![CI](https://github.com/.../workflows/ci/badge.svg)`).
- **Failure Alerts**:
  - Send notifications to **Slack** or **email** on pipeline failure.
  - Example (Slack):
    ```yaml
    - name: Notify Slack on failure
      if: failure()
      uses: rtCamp/action-slack-notify@v2
      env:
        SLACK_WEBHOOK: ${{ secrets.SLACK_WEBHOOK }}
        SLACK_COLOR: danger
        SLACK_TITLE: "CI/CD Pipeline Failed"
    ```

#### Why?
- **Transparency**: The team knows the status of every PR.
- **Accountability**: Failures are **visible and actionable**.

---

## 📋 Example Workflow

Here’s a **complete example** of a GitHub Actions workflow (`.github/workflows/ci-cd.yml`):

```yaml
name: CI/CD Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main, develop]

jobs:
  lint:
    name: Lint
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Cache node_modules
        uses: actions/cache@v3
        with:
          path: node_modules
          key: ${{ runner.os }}-node-${{ hashFiles('package-lock.json') }}
      - name: Install dependencies
        run: npm ci
      - name: Run ESLint
        run: npm run lint

  test:
    name: Test
    runs-on: ubuntu-latest
    needs: lint
    steps:
      - uses: actions/checkout@v4
      - name: Cache node_modules
        uses: actions/cache@v3
        with:
          path: node_modules
          key: ${{ runner.os }}-node-${{ hashFiles('package-lock.json') }}
      - name: Install dependencies
        run: npm ci
      - name: Run tests with coverage
        run: npm test -- --coverage --watchAll=false

  security:
    name: Security Audit
    runs-on: ubuntu-latest
    needs: lint
    steps:
      - uses: actions/checkout@v4
      - name: Install dependencies
        run: npm ci
      - name: Audit dependencies
        run: npm audit --audit-level=high
      - name: Scan for secrets
        uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

  deploy:
    name: Deploy
    runs-on: ubuntu-latest
    needs: [test, security]
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v4
      - name: Install dependencies
        run: npm ci
      - name: Build Docker image
        run: docker build -t app:latest .
      - name: Push to registry
        run: |
          echo "${{ secrets.DOCKER_PASSWORD }}" | docker login -u "${{ secrets.DOCKER_USERNAME }}" --password-stdin
          docker push app:latest
      - name: Deploy to staging
        run: ./deploy-to-staging.sh
      - name: Smoke test
        run: curl -f http://staging.app.com/health
```

---

## 📁 Configuration Files

To implement this pipeline, you’ll need:

1. **`.github/workflows/ci.yml`** :
   - Defines the pipeline jobs and steps.
2. **`jest.config.js`**:
   - Configures test coverage thresholds.
3. **`.eslintrc.js`**:
   - Defines linting rules.
4. **`Dockerfile`** (optional):
   - For containerized deployments.
5. **`docker-compose.yml`** (optional):
   - For local testing of the deployment setup.

---

## 🏆 Best Practices

1. **Start Small, Iterate**:
   - Begin with **lint → test → audit**, then add deployment later.
2. **Fail Fast**:
   - Run the **cheapest and fastest checks first** (e.g., lint before tests).
3. **Separate Environments**:
   - Always deploy to **staging** before production.
4. **Automate Everything**:
   - If a task is repetitive, **automate it** in the pipeline.
5. **Monitor Pipeline Performance**:
   - Use GitHub Actions’ **insights** to track runtime and optimize.
6. **Document Failures**:
   - If a stage fails, **explain why** in the pipeline output (e.g., "Tests failed: 5/10 passed").

---

## 🔗 Related Documentation

- **[TESTING.md](./TESTING.md)**: Testing policy (Jest, coverage requirements)
- **[CONTRIBUTING.md](./CONTRIBUTING.md)**: Commit conventions and code formatting
