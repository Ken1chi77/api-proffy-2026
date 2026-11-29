import { verify } from "argon2"
import { eq } from "drizzle-orm"
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod"
import jwt from "jsonwebtoken"
import z from "zod"
import { db } from "../database/client.ts"
import { users } from "../database/schema.ts"
import { env } from "../utils/env.ts"

export const loginRouter: FastifyPluginAsyncZod = async (server) => {
    server.post("/sessions", {
        schema: {
            tags: ["Auth"],
            summary: "Login",
            description: "Com o header `x-platform: web` o token vai em cookie httpOnly; caso contrário (mobile) vai no corpo da resposta.",
            body: z.object({
                email: z.email("E-mail é obrigatório"),
                password: z.string("A senha é obrigatória")
            }),
            response: {
                200: z.object({ token: z.string().optional() }),
                401: z.object({ message: z.string() })
            }
        }
    }, async (request, reply) => {
        const { email, password } = request.body

        const [user] = await db.select().from(users).where(eq(users.email, email))

        // Mesma resposta para "usuário não existe" e "senha errada"
        if (!user || !(await verify(user.password, password))) {
            return reply.status(401).send({ message: "Invalid credentials" })
        }

        const token = jwt.sign(
            { sub: user.id, role: user.role ?? "student" },
            env.JWT_TOKEN,
            { expiresIn: "1d" }
        )

        if (request.headers["x-platform"] === "web") {
            return reply
                .setCookie("token", token, {
                    path: "/",
                    httpOnly: true,
                    sameSite: "lax",
                    secure: env.NODE_ENV === "production",
                    maxAge: 60 * 60 * 24
                })
                .status(200)
                .send({})
        }

        return reply.status(200).send({ token })
    })
}
