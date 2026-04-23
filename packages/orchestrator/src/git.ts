import { execFile } from "node:child_process";
import { resolve } from "node:path";
import type { OrchestratorConfig } from "./types.js";

interface ExecResult {
  stdout: string;
  stderr: string;
}

export class GitManager {
  private projectDir: string;
  private mainBranch: string;

  constructor(config: OrchestratorConfig) {
    this.projectDir = config.projectDir;
    this.mainBranch = config.mainBranch;
  }

  // ── Private Helpers ──────────────────────────────────────────

  private exec(args: string[]): Promise<ExecResult> {
    return new Promise((resolve_fn, reject) => {
      execFile("git", args, { cwd: this.projectDir, timeout: 30_000 }, (err, stdout, stderr) => {
        if (err) {
          const error = new Error(`git ${args.join(" ")} failed: ${err.message}`);
          (error as NodeJS.ErrnoException & { stdout: string; stderr: string }).stdout = stdout;
          (error as NodeJS.ErrnoException & { stdout: string; stderr: string }).stderr = stderr;
          reject(error);
        } else {
          resolve_fn({ stdout: stdout.trim(), stderr: stderr.trim() });
        }
      });
    });
  }

  private worktreePath(taskId: number): string {
    return resolve(this.projectDir, `.orchestrator/worktrees/task-${taskId}`);
  }

  private branchName(taskId: number): string {
    return `task/${taskId}`;
  }

  // ── Public Methods ───────────────────────────────────────────

  async createWorktree(taskId: number): Promise<{ worktreePath: string; branch: string }> {
    const branch = this.branchName(taskId);
    const worktreePath = this.worktreePath(taskId);

    const { worktreeRegistered, branchExists } = await this.inspectExisting(branch, worktreePath);

    if (worktreeRegistered) {
      // Already-registered worktree — reuse as-is.
      return { worktreePath, branch };
    }

    if (branchExists) {
      // Branch exists but no registered worktree — attach the existing branch.
      await this.exec(["worktree", "add", worktreePath, branch]);
      return { worktreePath, branch };
    }

    await this.exec([
      "worktree",
      "add",
      "-b",
      branch,
      worktreePath,
      this.mainBranch,
    ]);

    return { worktreePath, branch };
  }

  private async inspectExisting(
    branch: string,
    worktreePath: string,
  ): Promise<{ worktreeRegistered: boolean; branchExists: boolean }> {
    let worktreeRegistered = false;
    try {
      const { stdout } = await this.exec(["worktree", "list", "--porcelain"]);
      worktreeRegistered = stdout
        .split("\n")
        .some((l) => l.startsWith("worktree ") && l.slice(9).trim() === worktreePath);
    } catch {
      // best-effort
    }

    let branchExists = false;
    try {
      await this.exec(["rev-parse", "--verify", `refs/heads/${branch}`]);
      branchExists = true;
    } catch {
      branchExists = false;
    }

    return { worktreeRegistered, branchExists };
  }

  async removeWorktree(taskId: number): Promise<void> {
    const worktreePath = this.worktreePath(taskId);
    const branch = this.branchName(taskId);

    try {
      await this.exec(["worktree", "remove", "--force", worktreePath]);
    } catch {
      // silently ignore — cleanup should not fail the run
    }

    try {
      await this.exec(["branch", "-D", branch]);
    } catch {
      // silently ignore
    }
  }

  async mergeTask(taskId: number): Promise<{ success: boolean; conflicts: string[] }> {
    const branch = this.branchName(taskId);

    await this.exec(["checkout", this.mainBranch]);
    const { stdout: preHead } = await this.exec(["rev-parse", "HEAD"]);

    try {
      await this.exec([
        "merge",
        "--no-ff",
        "-m",
        `Merge task ${taskId}`,
        branch,
      ]);
      const { stdout: postHead } = await this.exec(["rev-parse", "HEAD"]);
      if (preHead === postHead) {
        throw new Error(
          `merge no-op: HEAD unchanged at ${preHead} (task/${taskId} had no new commits)`,
        );
      }
      return { success: true, conflicts: [] };
    } catch {
      // Collect conflicting files
      let conflicts: string[] = [];
      try {
        const { stdout } = await this.exec(["diff", "--name-only", "--diff-filter=U"]);
        conflicts = stdout.length > 0 ? stdout.split("\n").filter(Boolean) : [];
      } catch {
        // best-effort — return empty list if we can't determine conflicts
      }
      return { success: false, conflicts };
    }
  }

  async commitPhase(taskId: number, phase: string, title: string): Promise<void> {
    const cwd = this.worktreePath(taskId);
    const run = (args: string[]) =>
      new Promise<{ stdout: string; stderr: string }>((res, rej) => {
        execFile("git", args, { cwd, timeout: 30_000 }, (err, stdout, stderr) => {
          if (err) {
            const error = new Error(`git ${args.join(" ")} failed: ${err.message}`);
            (error as NodeJS.ErrnoException & { stdout: string; stderr: string }).stdout = stdout;
            (error as NodeJS.ErrnoException & { stdout: string; stderr: string }).stderr = stderr;
            rej(error);
          } else {
            res({ stdout: stdout.trim(), stderr: stderr.trim() });
          }
        });
      });

    await run(["add", "-A"]);
    const { stdout: porcelain } = await run(["status", "--porcelain"]);
    if (porcelain.length === 0) return;
    const safeTitle = title.replace(/\n/g, " ").slice(0, 120);
    await run(["commit", "-m", `${phase}(task-${taskId}): ${safeTitle}`]);
  }

  /**
   * Returns context for a merge-conflict resolution agent: the commits on each
   * side since they diverged, plus the raw conflict diff.  Call this BEFORE
   * aborting the merge so the working tree still contains conflict markers.
   */
  async getConflictContext(taskId: number): Promise<string> {
    const branch = this.branchName(taskId);
    const sections: string[] = [];

    // Merge-base so the agent understands the fork point
    try {
      const { stdout } = await this.exec(["merge-base", this.mainBranch, branch]);
      sections.push(`## Merge base\n${stdout}`);
    } catch { /* best-effort */ }

    // Commits on the task branch since it diverged from main
    try {
      const { stdout } = await this.exec([
        "log", "--oneline", `${this.mainBranch}..${branch}`,
      ]);
      sections.push(`## Commits on task branch (${branch})\n${stdout || "(none)"}`);
    } catch { /* best-effort */ }

    // Commits on main since the task branch diverged
    try {
      const { stdout } = await this.exec([
        "log", "--oneline", `${branch}..${this.mainBranch}`,
      ]);
      sections.push(`## Commits on ${this.mainBranch} since branch point\n${stdout || "(none)"}`);
    } catch { /* best-effort */ }

    // The actual conflict diff (working tree with markers)
    try {
      const { stdout } = await this.exec(["diff"]);
      sections.push(`## Conflict diff\n\`\`\`diff\n${stdout}\n\`\`\``);
    } catch { /* best-effort */ }

    // List of conflicted files
    try {
      const { stdout } = await this.exec(["diff", "--name-only", "--diff-filter=U"]);
      sections.push(`## Conflicted files\n${stdout || "(none)"}`);
    } catch { /* best-effort */ }

    return sections.join("\n\n");
  }

  /**
   * After the agent resolves conflicts, stage everything and complete the
   * merge commit.  Returns true if the commit succeeds.
   */
  async stageAndCommitMerge(_taskId: number): Promise<boolean> {
    try {
      await this.exec(["add", "-A"]);
      await this.exec([
        "commit",
        "--no-edit",  // reuse the merge commit message git already prepared
      ]);
      return true;
    } catch {
      return false;
    }
  }

  async push(): Promise<void> {
    try {
      await this.exec(["remote", "get-url", "origin"]);
    } catch {
      return;
    }
    await this.exec(["push", "origin", this.mainBranch]);
  }

  async abortMerge(): Promise<void> {
    await this.exec(["merge", "--abort"]);
  }

  async getCurrentBranch(): Promise<string> {
    const { stdout } = await this.exec(["rev-parse", "--abbrev-ref", "HEAD"]);
    return stdout;
  }

  async ensureClean(): Promise<boolean> {
    const { stdout } = await this.exec(["status", "--porcelain"]);
    return stdout.length === 0;
  }

  async getFilesChangedByMerge(): Promise<string[]> {
    const { stdout: parents } = await this.exec(["rev-list", "--parents", "-n", "1", "HEAD"]);
    const parts = parents.trim().split(" ");
    if (parts.length < 3) {
      try {
        const { stdout } = await this.exec(["diff", "--name-only", "HEAD~1", "HEAD"]);
        return stdout.split("\n").filter(Boolean);
      } catch {
        return [];
      }
    }
    const { stdout } = await this.exec(["diff", "--name-only", "HEAD^1", "HEAD"]);
    return stdout.split("\n").filter(Boolean);
  }

  async getWorktreeDiff(taskId: number): Promise<string> {
    const wt = this.worktreePath(taskId);
    return new Promise((resolve_fn, reject) => {
      execFile("git", ["diff", "HEAD", "--", "."], { cwd: wt, timeout: 30_000, maxBuffer: 1024 * 1024 * 5 }, (err, stdout) => {
        if (err) reject(err);
        else resolve_fn(stdout.trim());
      });
    });
  }

  async getWorktreeDiffVsMain(taskId: number): Promise<string> {
    const branch = this.branchName(taskId);
    return new Promise((resolve_fn, reject) => {
      execFile("git", ["diff", `${this.mainBranch}...${branch}`, "--"], { cwd: this.projectDir, timeout: 30_000, maxBuffer: 1024 * 1024 * 5 }, (err, stdout) => {
        if (err) reject(err);
        else resolve_fn(stdout.trim());
      });
    });
  }

  async cleanupOrphanedWorktrees(): Promise<number> {
    const { stdout } = await this.exec(["worktree", "list", "--porcelain"]);

    // Parse porcelain output — each worktree block is separated by a blank line
    const blocks = stdout.split("\n\n").filter(Boolean);
    const worktreePrefix = resolve(this.projectDir, ".orchestrator/worktrees/");

    let orphanCount = 0;
    for (const block of blocks) {
      const pathLine = block.split("\n").find((l) => l.startsWith("worktree "));
      if (!pathLine) continue;
      const worktreeFsPath = pathLine.slice("worktree ".length).trim();
      if (worktreeFsPath.startsWith(worktreePrefix)) {
        orphanCount++;
      }
    }

    // Prune stale worktree administrative files
    try {
      await this.exec(["worktree", "prune"]);
    } catch {
      // best-effort
    }

    return orphanCount;
  }
}
