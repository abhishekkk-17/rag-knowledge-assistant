import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { UserError } from "./errors.js";

export const hashPassword = (pw) => bcrypt.hash(pw, 10);
export const checkPassword = (pw, hash) => bcrypt.compare(pw, hash);
export const signToken = (user, secret) => jwt.sign({ sub: user.id, role: user.role }, secret, { expiresIn: "7d" });

export const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

export function authMiddleware({ store, secret }) {
  return async (req, _res, next) => {
    try {
      const header = req.headers.authorization || "";
      const token = header.startsWith("Bearer ") ? header.slice(7) : "";
      if (!token) throw new UserError("Please log in first.", 401);
      let payload;
      try { payload = jwt.verify(token, secret); } catch { throw new UserError("Your session has expired. Please log in again.", 401); }
      const user = await store.findUserById(payload.sub);
      if (!user) throw new UserError("Account not found. Please log in again.", 401);
      req.user = user;
      next();
    } catch (e) { next(e); }
  };
}

export const requireAdmin = (req, _res, next) =>
  req.user?.role === "admin" ? next() : next(new UserError("Only admins can do this.", 403));
