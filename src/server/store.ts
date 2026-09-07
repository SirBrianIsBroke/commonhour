import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import type { Brief, Proposal } from '../shared/types.js';
import { briefSchema, planMeeting } from './planner.js';
export class DomainError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export class ProposalStore {
  db: DatabaseSync;
  constructor(path = ':memory:') {
    this.db = new DatabaseSync(path, { timeout: 5000 });
    this.db.exec(
      'PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS proposals (id TEXT PRIMARY KEY,owner TEXT NOT NULL,command_id TEXT NOT NULL,fingerprint TEXT NOT NULL,document TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(owner,command_id));',
    );
  }
  close() {
    this.db.close();
  }
  list(owner: string): Proposal[] {
    return this.db
      .prepare('SELECT document FROM proposals WHERE owner=? ORDER BY created_at DESC,rowid DESC')
      .all(owner)
      .map((row) => JSON.parse(String(row.document)));
  }
  get(owner: string, id: string): Proposal {
    const row = this.db
      .prepare('SELECT document FROM proposals WHERE owner=? AND id=?')
      .get(owner, id);
    if (!row) throw new DomainError(404, 'That proposal is not in this notebook.');
    return JSON.parse(String(row.document));
  }
  save(
    owner: string,
    input: Brief,
    start: string,
    commandId: string,
  ): { proposal: Proposal; replayed: boolean } {
    const brief = briefSchema.parse(input),
      fingerprint = createHash('sha256').update(JSON.stringify({ brief, start })).digest('hex');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const prior = this.db
        .prepare('SELECT fingerprint,document FROM proposals WHERE owner=? AND command_id=?')
        .get(owner, commandId);
      if (prior) {
        if (prior.fingerprint !== fingerprint)
          throw new DomainError(409, 'This retry key already belongs to another proposal.');
        this.db.exec('COMMIT');
        return { proposal: JSON.parse(String(prior.document)), replayed: true };
      }
      if (
        Number(
          this.db.prepare('SELECT COUNT(*) AS count FROM proposals WHERE owner=?').get(owner)
            ?.count,
        ) >= 20
      )
        throw new DomainError(
          422,
          'This demo notebook holds 20 proposals. Your existing calendar downloads still work.',
        );
      const result = planMeeting(brief),
        slot = result.slots.find((s) => s.start === start);
      if (!slot || result.issues.length)
        throw new DomainError(
          422,
          'That time is not a current suggested match. Find a common hour again.',
        );
      const proposal: Proposal = {
        id: randomUUID(),
        title: brief.title,
        brief,
        slot,
        createdAt: new Date().toISOString(),
      };
      this.db
        .prepare('INSERT INTO proposals VALUES(?,?,?,?,?,?)')
        .run(
          proposal.id,
          owner,
          commandId,
          fingerprint,
          JSON.stringify(proposal),
          proposal.createdAt,
        );
      this.db.exec('COMMIT');
      return { proposal, replayed: false };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
