import bcrypt from "bcrypt";
import { connectDatabase, disconnectDatabase } from "../config/db";
import { env } from "../config/env";
import { ROLES } from "../constants/roles";
import { User } from "../modules/users/user.model";

async function seedAdmin(): Promise<void> {
  const name = env.ADMIN_SEED_NAME;
  const email = env.ADMIN_SEED_EMAIL?.toLowerCase();
  const password = env.ADMIN_SEED_PASSWORD;

  const missing: string[] = [];
  if (!name) missing.push("ADMIN_SEED_NAME");
  if (!email) missing.push("ADMIN_SEED_EMAIL");
  if (!password) missing.push("ADMIN_SEED_PASSWORD");

  if (missing.length > 0) {
    console.error(
      `[seed:admin] Missing required environment variable(s): ${missing.join(", ")}`
    );
    process.exitCode = 1;
    return;
  }

  await connectDatabase();

  try {
    const existing = await User.findOne({ email });
    if (existing) {
      console.log(
        `[seed:admin] User with email "${email}" already exists (role=${existing.role}). Skipping without modifying password.`
      );
      return;
    }

    const passwordHash = await bcrypt.hash(password!, env.BCRYPT_SALT_ROUNDS);
    const created = await User.create({
      name: name!,
      email: email!,
      passwordHash,
      role: ROLES.ADMIN,
      isActive: true,
    });

    console.log(
      `[seed:admin] Created ADMIN user "${created.email}" (id=${created._id.toString()}).`
    );
  } finally {
    await disconnectDatabase();
  }
}

seedAdmin().catch((err: unknown) => {
  console.error("[seed:admin] Failed:", err);
  process.exit(1);
});
