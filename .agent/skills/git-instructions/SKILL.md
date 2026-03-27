---
name: git-instructions
description: Git workflow and version control guidelines for the Stocron project. Use when the user asks to commit, push, pull, branch, merge, resolve conflicts, check status, view history, or perform any git operation. Also use when deploying or publishing code changes.
---

# Git Instructions

Git workflow for the **Stocron by RTR** project hosted at `https://github.com/RTR95/stockIt_by_RTR.git`.

## Repository Info

- **Remote**: `origin` → `https://github.com/RTR95/stockIt_by_RTR.git`
- **Default branch**: `mainline` (not `main`)
- **Branches**: `mainline`, `No_history(minimal)`

## Quick Reference

```bash
# Status & info
git status
git log --oneline -10
git diff --stat

# Stage & commit
git add -A
git commit -m "type: concise description"

# Push to remote
git push origin mainline

# Pull latest
git pull origin mainline
```

## Commit Message Convention

Use conventional commit format:

```
type: short description (max 72 chars)
```

| Type | When to Use |
|------|-------------|
| `feat` | New feature or capability |
| `fix` | Bug fix |
| `refactor` | Code restructuring, no behavior change |
| `style` | UI/CSS changes, formatting |
| `docs` | Documentation updates |
| `chore` | Build, config, dependency changes |
| `data` | Data pipeline or download script changes |
| `ml` | ML model, training, or inference changes |

**Examples:**
```
feat: add scenario simulator for macro shocks
fix: resolve import error in render_user_profile
ml: train LightGBM classifier on 200 stocks
chore: add podman-compose.yml for container support
data: update delisted stock download script
```

## Branching Strategy

```
mainline (production)
  └── feature/short-description
  └── fix/issue-description
```

### Creating a Feature Branch
```bash
git checkout mainline
git pull origin mainline
git checkout -b feature/my-feature
# ... make changes ...
git add -A
git commit -m "feat: description"
git push origin feature/my-feature
```

### Merging Back
```bash
git checkout mainline
git pull origin mainline
git merge feature/my-feature
git push origin mainline
git branch -d feature/my-feature
```

## What NOT to Commit

The `.gitignore` already excludes these — never force-add them:

| Category | Paths |
|----------|-------|
| **Data files** | `data/prices/`, `data/stock_info/`, `data/financials/`, `data/delisted/`, `*.parquet`, `*.db` |
| **ML models** | `models/classifier/`, `models/forecaster/`, `models/explainer/` |
| **Secrets** | `.env`, `.env.local` |
| **Build artifacts** | `__pycache__/`, `build/`, `dist/`, `venv/` |
| **Logs** | `*.log`, `logs/` |

## Pre-Push Checklist

Before pushing, verify:

1. `git status` — no unintended files staged
2. `git diff --cached` — review what's being committed
3. Ensure services start without errors and health checks pass.
4. No secrets or API keys in committed files

## Conflict Resolution

```bash
# Pull with rebase to keep history clean
git pull --rebase origin mainline

# If conflicts arise:
# 1. Edit conflicted files (look for <<<<<<< markers)
# 2. Stage resolved files
git add <resolved-file>
# 3. Continue rebase
git rebase --continue
```

## Undoing Mistakes

```bash
# Unstage files
git reset HEAD <file>

# Discard local changes to a file
git checkout -- <file>

# Undo last commit (keep changes)
git reset --soft HEAD~1

# Undo last commit (discard changes) — DANGEROUS
git reset --hard HEAD~1
```
