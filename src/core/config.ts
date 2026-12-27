import { readFile } from 'node:fs/promises'
import { z } from 'zod'

const nonEmpty = z.string().trim().min(1, 'Must be a non-empty string')

/** A leading dash would make it a docker option. */
export const imageName = z.string().regex(/^[^-\s]\S*$/, 'Must be an image name')

/** A public page. Links are shown to the agent and kept in results, so they must not hold secrets. */
const link = z
  .url({ protocol: /^https?$/, error: 'Must be an http(s) URL', abort: true })
  .refine((url) => {
    const { username, password } = new URL(url)
    return !username && !password
  }, 'Must not contain a username or password')

const competitorSchema = z.strictObject({
  id: nonEmpty,
  adapter: nonEmpty,
  model: nonEmpty,
  options: z.record(z.string(), z.unknown()).optional()
})

export const benchmarkConfigSchema = z
  .strictObject({
    version: z.literal(1),
    id: nonEmpty,
    name: nonEmpty,
    task: z.strictObject({
      prompt: nonEmpty,
      repository: z.strictObject({
        path: nonEmpty,
        commit: nonEmpty
      }),
      /** Reference pages for the agent, such as the issue being fixed. */
      links: z.array(link).optional()
    }),
    competitors: z.array(competitorSchema).min(2, 'A benchmark needs at least 2 competitors'),
    limits: z.strictObject({
      timeoutSeconds: z.number().int().positive()
    }),
    /** How to test each competitor's changes. Runs aren't graded without it. */
    grading: z
      .strictObject({
        image: imageName,
        /** A shell command, run in the repository. Exit code 0 means the changes pass. */
        command: nonEmpty,
        timeoutSeconds: z.number().int().positive()
      })
      .optional()
  })
  .superRefine((config, ctx) => {
    const seen = new Set<string>()
    config.competitors.forEach((competitor, index) => {
      if (seen.has(competitor.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['competitors', index, 'id'],
          message: `Duplicate competitor id "${competitor.id}"`
        })
      }
      seen.add(competitor.id)
    })
  })

export type BenchmarkConfig = z.infer<typeof benchmarkConfigSchema>
export type Competitor = BenchmarkConfig['competitors'][number]
export type BenchmarkTask = BenchmarkConfig['task']
export type BenchmarkGrading = NonNullable<BenchmarkConfig['grading']>
export type BenchmarkLimits = BenchmarkConfig['limits']

export class ConfigError extends Error {
  constructor(
    message: string,
    readonly problems: string[] = []
  ) {
    super(problems.length ? `${message}\n${problems.map((p) => `  - ${p}`).join('\n')}` : message)
    this.name = 'ConfigError'
  }
}

/** Formats a Zod path like ['competitors', 1, 'id'] as "competitors[1].id". */
function formatPath(path: PropertyKey[]): string {
  if (path.length === 0) return '(root)'
  return path
    .map((part, i) =>
      typeof part === 'number' ? `[${part}]` : i === 0 ? String(part) : `.${String(part)}`
    )
    .join('')
}

export function parseConfig(data: unknown): BenchmarkConfig {
  const result = benchmarkConfigSchema.safeParse(data)
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `${formatPath(issue.path)}: ${issue.message}`
    )
    throw new ConfigError('Invalid benchmark configuration:', problems)
  }
  return result.data
}

export async function loadConfig(filePath: string): Promise<BenchmarkConfig> {
  let text: string
  try {
    text = await readFile(filePath, 'utf8')
  } catch (err) {
    throw new ConfigError(`Cannot read benchmark config "${filePath}": ${(err as Error).message}`)
  }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (err) {
    throw new ConfigError(
      `Benchmark config "${filePath}" is not valid JSON: ${(err as Error).message}`
    )
  }
  try {
    return parseConfig(data)
  } catch (err) {
    if (err instanceof ConfigError) {
      throw new ConfigError(`Invalid benchmark configuration in "${filePath}":`, err.problems)
    }
    throw err
  }
}
