import type { FastifyRequest } from "fastify"

export function getAuthenticatedUserFromRequest(request: FastifyRequest) {
    const user = request.user

    // Defesa extra: só ocorre se a rota esquecer de usar o hook checkRequestJWT
    if (!user) {
        throw new Error("Invalid authentication")
    }

    return user
}
