import jwt from "jsonwebtoken"
import bcrypt from "bcryptjs"

const SECRET = process.env.JWT_SECRET!

export const hashPassword = (password: string) => bcrypt.hash(password, 10)
export const comparePassword = (password: string, hash: string) =>
  bcrypt.compare(password, hash)

export const signToken = (userId: string) =>
  jwt.sign({ userId }, SECRET, { expiresIn: "7d" })

export const verifyToken = (token: string): { userId: string } | null => {
  try {
    return jwt.verify(token, SECRET) as { userId: string }
  } catch {
    return null
  }
}