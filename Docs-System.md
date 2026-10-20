# Documentation System — How These Files Work

Created 2026-10-07 so progress, tests, debug logs and specs stay in sync without being
asked.

---

## The Four Files

| File | Records | Updated |
|---|---|---|
| **`progress.md`** | What is done, in progress, current task, next task | **After every step** |
| **`Test/front-end/test.md`** | Every test carried out, by area | After each test run |
| **`Debug/front-end.md`**, **`Debug/backend.md`** | Every error: what, why, fix, current state | The moment it is resolved |
| **`Specs/front-end-visual/`**, **`Specs/backend/`** | The design/technical plan **before** building | Before non-trivial work |

---

## The Rule

**`progress.md` is the single answer to "where are we?"**

I update it automatically at the end of every piece of work. You never need to ask.

### The four sections, always in this order

1. ✅ **Done** — completed and verified
2. 🔄 **In Progress** — started, not finished
3. 🎯 **Working On Now** — the single current task
4. ⏭ **Next** — written *before* the next task starts, so it is never a surprise

### What "any step" means

Updating `progress.md` is not reserved for milestones. It happens after:

- A feature is built
- A test is run
- A bug is found and fixed
- A decision is made
- A file is created or deleted
- A push or branch change
- A question is answered that changes direction

Small work still gets a line. If it changed the state, it gets recorded.

---

## Sync Rules

| Trigger | Action |
|---|---|
| Any error encountered | Add an entry to the relevant `Debug/` file — even if trivial |
| Error resolved | Update that entry's **State Now** to RESOLVED |
| Feature built | Create/extend the spec **first**, then update `progress.md` |
| Test executed | Add to `Test/front-end/test.md` under its category |
| Decision made | Record in `progress.md` ✅ Done **and** in the relevant spec |
| Phase completed | Move the item to ✅ Done, write the next into ⏭ Next |

**Never** leave a spec describing something already built without updating it.
**Never** leave a debug entry without a current state.

---

## Reading Order

When picking up work — mine or a new session:

```
1. progress.md          → where we are, what's next
2. Debug/*/             → what has gone wrong before
3. Specs/               → how the current feature should behave
4. Test/front-end/      → what has already been verified
```

That order gives full context without guessing.

---

## File Locations

```
progress.md                              ← you are here
Test/front-end/test.md
Debug/front-end.md
Debug/backend.md                         ← created when backend errors begin
Specs/front-end-visual/001 … 004
Specs/backend/web-to-inventory-sync.md
```

---

## Maintaining This

This file explains the system itself. If the structure changes, update this file first.