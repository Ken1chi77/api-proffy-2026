import type { FastifyReply, FastifyRequest } from "fastify"
import jwt from "jsonwebtoken"
import z from "zod"
import { env } from "../../utils/env.ts"

const jwtPayloadSchema = z.object({
    sub: z.string(),
    role: z.enum(["student", "teacher"])
})

export type JWTPayload = z.infer<typeof jwtPayloadSchema>

export async function checkRequestJWT(request: FastifyRequest, reply: FastifyReply) {
    // Prioridade para o cookie (web); se não existir, usa o header Authorization (mobile)
    const rawToken = request.cookies.token ?? request.headers.authorization

    if (!rawToken) {
        return reply.status(401).send()
    }

    // Aceita tanto "<token>" quanto "Bearer <token>"
    const token = rawToken.replace(/^Bearer\s+/i, "")

    try {
        const decoded = jwt.verify(token, env.JWT_TOKEN)

        // Garante que o payload tem o formato assinado no login (sem cast inseguro)
        request.user = jwtPayloadSchema.parse(decoded)
    } catch {
        // Token inválido, expirado, malformado ou com payload inesperado
        return reply.status(401).send()
    }

    // Sem reply.send(): o Fastify segue automaticamente para o handler
}
