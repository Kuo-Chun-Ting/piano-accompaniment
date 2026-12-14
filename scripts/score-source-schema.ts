import { writeFileSync } from 'node:fs'
import { z } from 'zod'
import { ViewerScoreDataSchema } from '../tools/audio-score-viewer/viewerData'

const schema = z.toJSONSchema(ViewerScoreDataSchema)
writeFileSync(new URL('../docs/schemas/score-source.schema.json', import.meta.url), JSON.stringify(schema, null, 2) + '\n')
