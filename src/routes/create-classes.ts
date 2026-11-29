import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "../database/client.ts"
import { classSchedule, classes } from "../database/schema.ts"
import { convertHoursToMinutes } from "../utils/convert-hours-to-minutes.ts"
import { getAuthenticatedUserFromRequest } from "../utils/get-authenticated-user-from-request.ts"
import { checkRequestJWT } from "./hooks/check-request-jwt.ts"

const timeSchema = z.string("O horário é obrigatório").regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o formato HH:MM")

export const createClassesRouter: FastifyPluginAsyncZod = async (server) => {
    server.post("/classes", {
        preHandler: [checkRequestJWT],
        schema: {
            tags: ["Classes"],
            summary: "Create class",
            description: "Rota protegida: exige JWT válido (cookie `token` ou header `Authorization`).",
            security: [{ bearerAuth: [] }],
            body: z.object({
                subject: z.string("A matéria é obrigatória").min(1),
                cost: z.number("O custo é obrigatório").nonnegative(),
                schedules: z.array(
                    z.object({
                        week_day: z.coerce.number("O dia da semana é obrigatório").int().min(0).max(6),
                        from: timeSchema,
                        to: timeSchema
                    }).refine(
                        (s) => convertHoursToMinutes(s.from) < convertHoursToMinutes(s.to),
                        "O horário inicial deve ser anterior ao final"
                    )
                ).min(1, "Informe ao menos um horário")
            }),
            response: {
                201: z.object({ classId: z.uuid() }),
                500: z.object({ message: z.string() })
            }
        }
    }, async (request, reply) => {
        // O usuário vem sempre do token, nunca do body
        const user = getAuthenticatedUserFromRequest(request)
        const { subject, cost, schedules } = request.body

        try {
            // Transação: ou grava a aula com todos os horários, ou nada
            const classId = await db.transaction(async (tx) => {
                const [createdClass] = await tx.insert(classes).values({
                    subject,
                    cost: `${cost}`,
                    userId: user.sub
                }).returning({ id: classes.id })

                await tx.insert(classSchedule).values(
                    schedules.map((schedule) => ({
                        weekDay: schedule.week_day,
                        from: convertHoursToMinutes(schedule.from),
                        to: convertHoursToMinutes(schedule.to),
                        classId: createdClass.id
                    }))
                )

                return createdClass.id
            })

            return reply.status(201).send({ classId })
        } catch (error) {
            request.log.error(error)
            return reply.status(500).send({ message: "Unexpected error while creating new class" })
        }
    })
}
