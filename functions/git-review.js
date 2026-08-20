import { step } from "inngest"; // Start dev server: npx inngest-cli dev -u http://localhost:3000/api/inngest
import { inngest } from "../inngest/client.js";
import { octokit } from "../lib/github.js";
import { channel } from "inngest/realtime";
import { run } from "@openai/agents";
import { githubPRAgent } from "../agents/github-review-agent.js";
export const githubPullResquestReview = inngest.createFunction(
  {
    id: "github-pr-review",
    triggers: [
      {
        event: "github/pullrequest.review",
      },
    ],
  },
  //define steps
  //event: { "owner:", "repo"}
  async ({ event, step }) => {
    const { owner, repo, pull_number } = event.data;
    //1. Fetch the Pulll request Information
    const pullInfo = await step.run(
      "fetch-pull-request-information",
      async () => {
        try {
          const pullrequestObject = await octokit.pulls.get({
            owner,
            repo,
            pull_number,
          });

          return {
            id: pullrequestObject.data.id,
            title: pullrequestObject.data.title,
            state: pullrequestObject.data.state,
            diffurl: pullrequestObject.data.diff_url,
            number: pullrequestObject.data.number,
            url: pullrequestObject.data.url,
            comments: pullrequestObject.data.comments,
            head: {
              ref: pullrequestObject.data.head.ref,
              sha: pullrequestObject.data.head.sha,
            },
          };
        } catch (error) {
          return null;
        }
      },
    );
    if (!pullInfo)
      return {
        message: "Pull request not found",
        skipped: true,
      };

    if (pullInfo.state !== "open")
      return {
        message: "Pull request not found",
        skipped: true,
        completed: false,
      };

    //Step2
    const change = await step.run("fetch-changes", async () => {
      const changeResult = await octokit.paginate(octokit.pulls.listFiles, {
        owner,
        repo,
        pull_number,
        per_page: 20,
      });
      return changeResult.map((change) => ({
        filename: change.filename,
        status: change.status,
        changes: change.changes,
        patch: change.patch,
        additions: change.additions,
        previous_filename: change.previous_filename,
      }));
    });
    if (change.length == 0)
      return {
        message: "No changes in PR",
        skipped: true,
      };

    const aiResponse = await step.run("ai-analyse", async () => {
      const llmResponse = await run(
        githubPRAgent,
        `
        Pull Request Info: ${(JSON.stringify(pullInfo), null, 2)}
        \n\n
        Change: ${(JSON.stringify(change), null, 2)}
        `,
      );
      return {
        result: llmResponse.finalOutput,
      };
    });
    // await step.run("post-comment", async () => {
    //   const body = ` ${aiResponse.result.content}\n\n
    //     Critical Changes:
    //     ${aiResponse.result.criticalFixes.join("\n")}
    //     Suggestion:
    //     ${aiResponse.result.suggestions.join("\n")}
    //     `;

    //   const reviewResult = await octokit.pulls.createReview({
    //     owner,
    //     repo,
    //     pull_number,
    //     commit_id: pullInfo.head, //latest commit/head
    //     event: aiResponse.result.event,
    //     body,
    //   });

    //   // Also post a PR-level comment (issues.createComment) referencing the same content
    //   const commentResult = await octokit.issues.createComment({
    //     owner,
    //     repo,
    //     issue_number: pull_number,
    //     body,
    //   });

    //   // return { reviewResult, commentResult };
    // });
    await step.run("post-comment", async () => {
      const { criticalFixes, suggestions, content } = aiResponse.result;

      const sections = [content];

      if (criticalFixes?.length)
        sections.push(
          `**Critical Changes:**\n${criticalFixes.map((fix) => `- ${fix}`).join("\n")}`,
        );

      if (suggestions?.length)
        sections.push(
          `**Suggestions:**\n${suggestions.map((suggestion) => `- ${suggestion}`).join("\n")}`,
        );

      await octokit.issues.createComment({
        owner,
        repo,
        issue_number: pull_number,
        body: sections.join("\n\n"),
      });
    });
  },
);
