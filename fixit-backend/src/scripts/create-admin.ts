import 'dotenv/config';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { hashPassword } from '../services/password.service.js';

// One-time provisioning of the first dashboard admin. Reads
// ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD from the environment, hashes
// the password and refuses to run if any admin exists. It never prints the
// password or its hash.
const inputSchema = z.object({
  email: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
    z.email().max(254),
  ),
  // bcrypt only uses the first 72 bytes, so longer input is rejected.
  password: z.string().min(12, 'at least 12 characters').max(72, 'at most 72 characters'),
});

async function main(): Promise<void> {
  const parsed = inputSchema.safeParse({
    email: process.env.ADMIN_BOOTSTRAP_EMAIL,
    password: process.env.ADMIN_BOOTSTRAP_PASSWORD,
  });

  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
    throw new Error(
      `Invalid or missing ADMIN_BOOTSTRAP_EMAIL / ADMIN_BOOTSTRAP_PASSWORD (check: ${fields.join(', ')}).`,
    );
  }

  if ((await prisma.admin.count()) > 0) {
    throw new Error('An admin already exists. Nothing was created.');
  }

  const passwordHash = await hashPassword(parsed.data.password);

  try {
    await prisma.admin.create({ data: { email: parsed.data.email, passwordHash } });
  } catch (error) {
    // Two concurrent runs would collide on the unique email.
    if ((error as { code?: string }).code === 'P2002') {
      throw new Error('An admin with this email already exists. Nothing was created.');
    }
    throw new Error('Could not create the admin.');
  }

  console.log(`Admin created for ${parsed.data.email}.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Admin creation failed.');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
