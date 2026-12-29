import { UserError } from "./errors.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateRegister(b = {}) {
  const name = String(b.name || "").trim();
  const email = String(b.email || "").trim().toLowerCase();
  const password = String(b.password || "");
  if (name.length < 2 || name.length > 60) throw new UserError("Please enter your name (2 to 60 characters).");
  if (!EMAIL.test(email)) throw new UserError("Please enter a valid email address.");
  if (password.length < 8 || password.length > 100) throw new UserError("Password must be 8 to 100 characters.");
  return { name, email, password };
}

export function validateLogin(b = {}) {
  const email = String(b.email || "").trim().toLowerCase();
  const password = String(b.password || "");
  if (!email || !password) throw new UserError("Enter your email and password.");
  return { email, password };
}

export function validateQuestion(b = {}) {
  const question = String(b.question || "").trim();
  if (question.length < 3) throw new UserError("Please type a longer question.");
  if (question.length > 600) throw new UserError("Please keep the question under 600 characters.");
  return question;
}
