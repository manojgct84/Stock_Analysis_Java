---
name: skill-creator
description: Guide for creating new Agent Skills. Use when the user asks to create, design, or build a new skill, or when packaging existing workflows into reusable skill format.
---

# Skill Creator

This skill provides guidance for creating effective skills.

## About Skills

Skills are folders of instructions, scripts, and resources that extend agent capabilities for specialized tasks. Each skill lives in `.agent/skills/<skill-name>/` and must contain a `SKILL.md` file.

### What Skills Provide
- Domain expertise packaged as reusable instructions
- New capabilities via scripts and assets
- Repeatable workflows with consistent behavior

## Core Principles

### Concise is Key
Only add context the agent doesn't already have. Challenge each piece of information: "Does the agent really need this?" Prefer concise examples over verbose explanations.

### Set Appropriate Degrees of Freedom
- **High freedom** (text instructions): Multiple valid approaches, context-dependent
- **Medium freedom** (pseudocode/parameterized scripts): Preferred pattern exists, some variation OK
- **Low freedom** (specific scripts, few params): Fragile operations, consistency critical

### Anatomy of a Skill

```
skill-name/
├── SKILL.md       # Required - instructions and metadata
├── scripts/       # Optional - helper scripts
├── references/    # Optional - documentation, schemas
└── assets/        # Optional - templates, boilerplate
```

## Skill Creation Process

1. **Understand** the skill with concrete examples
2. **Plan** reusable contents (scripts, references, assets)
3. **Initialize** the skill directory with SKILL.md
4. **Implement** resources and write instructions
5. **Test** by running scripts and using the skill
6. **Iterate** based on real usage

### SKILL.md Format

```yaml
---
name: my-skill-name
description: What it does AND when to use it. Include trigger keywords.
---
```

The description is the primary triggering mechanism. Include:
- What the skill does
- Specific triggers/contexts for when to use it
- Keywords the agent can match against

### Body Guidelines
- Use imperative/infinitive form
- Include decision trees for complex workflows
- Reference bundled scripts with `--help` usage
- Keep instructions concise — the agent is already capable
