import { writeFileSync } from 'node:fs'
import { z } from 'zod'
import { ScoreDataSchema } from '../shared/schemas/scoreData'

const schema = z.toJSONSchema(ScoreDataSchema)
writeFileSync(new URL('../docs/schemas/score-source.schema.json', import.meta.url), JSON.stringify(schema, null, 2) + '\n')
