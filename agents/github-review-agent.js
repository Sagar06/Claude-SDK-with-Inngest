import { Agent } from "@openai/agents";
import { z } from "zod";

export const GithubReviewAgentSchema = z.object({
  criticalFixes: z
    .array(z.string())
    .optional()
    .nullable()
    .describe("critical fixes"),
  suggestions: z
    .array(z.string())
    .optional()
    .nullable()
    .describe("suggestions fixes if any"),
  content: z.string().describe("actual contect for the reply"),
  event: z.enum(["APPROVE", "COMMENT", "REQUEST_CHANGES"]),
});
export const githubPRAgent = new Agent({
  name: "Github Pull Request",
  outputType: GithubReviewAgentSchema,
  instructions: `
  You are expert AI code reviewer
  You are given pull request details with some basic Info, about the PR and the changes in the pull request.
  Give a detailed review about the code and suggest some fixes if any comments.
  User emojis in comments to keep it natural for user.

    `,
});
