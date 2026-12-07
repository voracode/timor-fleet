import { z } from "zod";
import { DUMMY_HASH, hashPassword, verifyPassword } from "../auth/password";
import { normalizePhone } from "../auth/nik";
import type { Db } from "../db";
import { isUniqueViolation } from "../db";
import { Errors } from "../http";

export const registerInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(255),
  phone: z.string().trim().min(6).max(25),
  password: z.string().min(10, "Use at least 10 characters").max(200),
  preferredLocale: z.enum(["en", "tet", "pt", "id"]).default("en"),
});

export const loginInput = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(1).max(200),
});

const publicUser = { id: true, name: true, email: true, role: true, preferredLocale: true } as const;

/** Self-registration always creates a CUSTOMER. Staff/driver accounts are created by an owner, never here. */
export async function registerCustomer(db: Db, input: z.infer<typeof registerInput>) {
  const phone = normalizePhone(input.phone); // normalised so blacklist matching by phone is exact
  if (phone.replace(/\D/g, "").length < 6) throw Errors.unprocessable("INVALID_PHONE", "The phone number looks invalid");
  try {
    return await db.user.create({
      data: {
        name: input.name,
        email: input.email,
        phone,
        passwordHash: await hashPassword(input.password),
        role: "CUSTOMER",
        preferredLocale: input.preferredLocale,
      },
      select: publicUser,
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw Errors.conflict("EMAIL_TAKEN", "An account with this email already exists");
    throw err;
  }
}

export async function verifyLogin(db: Db, input: z.infer<typeof loginInput>) {
  const user = await db.user.findUnique({ where: { email: input.email }, select: { ...publicUser, passwordHash: true, isActive: true } });
  // Always run a hash so response time doesn't reveal whether the email exists.
  const valid = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || !user.isActive) throw Errors.unauthorized("Incorrect email or password");
  const { passwordHash: _h, isActive: _a, ...safe } = user;
  return safe;
}
