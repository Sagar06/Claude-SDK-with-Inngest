import { step } from "inngest";
import { inngest } from "../inngest/client.js";
import { octokit } from "../lib/github.js";
import { channel } from "inngest/realtime";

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
  },
);
