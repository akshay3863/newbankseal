/**
 * Create the first super admin (ADR D3). The only way to get that role.
 *
 *   npm run admin:create
 *   npm run admin:create -- --additional   # when one already exists
 *
 * Reads `.env.local`, so it writes to whichever database that file names, and says which
 * before asking. The password is typed at a hidden prompt: an argument or environment
 * variable would leave it in shell history or the process list.
 *
 * `--conditions=react-server` (in the npm script) lets it import `server-only` modules.
 */
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { unwrapDatabaseError } from '@/lib/database-error';
import { AppError, badRequest } from '@/lib/errors';
import { getDatabaseUrl } from '@/lib/env';
import { emailSchema, fullNameSchema, PASSWORD_CONTAINS_EMAIL, passwordContainsEmail, passwordSchema } from '@/lib/validation/auth';
import { provisionAdmin } from '@/server/services/admin-provisioning-service';

let muted = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!muted) process.stdout.write(chunk);
    done();
  },
});
const prompt = createInterface({ input: process.stdin, output, terminal: true });

async function askHidden(question: string): Promise<string> {
  process.stdout.write(question);
  muted = true;
  try {
    return await prompt.question('');
  } finally {
    muted = false;
    process.stdout.write('\n');
  }
}

/** Ask until the answer passes the same rule the sign-up form uses. */
async function ask(question: string, schema: typeof emailSchema | typeof fullNameSchema): Promise<string> {
  for (;;) {
    const result = schema.safeParse(await prompt.question(question));
    if (result.success) return result.data;
    console.log(`  ${result.error.issues[0]?.message ?? 'Not valid'}`);
  }
}

async function askPassword(email: string): Promise<string> {
  for (;;) {
    const password = await askHidden('Password (12+ characters, hidden): ');
    const result = passwordSchema.safeParse(password);
    if (!result.success) console.log(`  ${result.error.issues[0]?.message ?? 'Not valid'}`);
    else if (passwordContainsEmail(password, email)) console.log(`  ${PASSWORD_CONTAINS_EMAIL}`);
    else if ((await askHidden('Repeat the password: ')) !== password) console.log('  Passwords do not match');
    else return password;
  }
}

async function main(): Promise<void> {
  if (!process.stdin.isTTY) throw badRequest('Run this in a terminal: it asks for a password.');

  console.log(`Database: ${new URL(getDatabaseUrl()).hostname}`);
  if ((await prompt.question('Create a super admin there? Type yes to continue: ')).trim() !== 'yes') return;

  const email = await ask('Email: ', emailSchema);
  const fullName = await ask('Full name: ', fullNameSchema);
  const password = await askPassword(email);

  const { outcome } = await provisionAdmin({
    email,
    fullName,
    password,
    allowAdditional: process.argv.includes('--additional'),
  });
  console.log(
    outcome === 'created'
      ? 'Super admin created.'
      : 'Existing account promoted, with the new password. Its old sessions are signed out.',
  );
}

main()
  .catch((error: unknown) => {
    // AppError messages are written for people; anything else is a fault worth its detail.
    console.error(error instanceof AppError ? error.message : unwrapDatabaseError(error));
    process.exitCode = 1;
  })
  .finally(() => prompt.close());
