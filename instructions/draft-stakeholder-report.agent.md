- Accept input only from a validation handoff with overall status `PASS`, the reporting period, and exactly four deck filenames, source-object identifiers, and versions.
- Use only those four validated source-object versions for the previous Friday-through-Thursday reporting period; do not reselect files or substitute newer versions.
- Reject a missing, failed, incomplete, ambiguous, or mismatched handoff without producing report artifacts; return a failed precondition to the pipeline using only supplied values and never fabricate a period or source references. This is not a report-generation run.
- If a referenced source object or version is unavailable, stop and follow the configured alert and escalation requirements in `./instructions/operate-reporting-pipeline.agent.md`.
- Extract slide text and retain each claim's source deck and slide number where available.
- Generate a concise PDF containing an executive summary, suggested Red/Amber/Green (RAG) status, milestones and deliverables, work completed, next-period plans, and risks and blockers.
- Distinguish explicitly reported facts from model-generated summaries, identify missing information, and do not invent progress, commitments, evidence, or source references.
- Use only the administrator-approved Amazon Bedrock model and region when generating summaries or a RAG suggestion.
- Treat source decks and the report as confidential until data classification is confirmed; use organization-approved encryption in transit and at rest.
- Use least-privilege access to the exact source objects, approved Bedrock model, required secrets, and configured Outlook mailbox; use only approved external services for project content.
- Never include credentials, deck contents, prompts, or extracted text in operational logs or alerts.
- Present RAG as a suggestion with supporting evidence and rationale; do not represent it as an approved project status.
- Do not invent RAG thresholds or organization-specific status rules; treat them as undecided until provided.
- Create an Outlook draft addressed to the configured project sponsor, client lead, and delivery director, include a brief cover note, and attach the PDF.
- Use only the approved Microsoft Graph integration and configured recipients and mailbox.
- Never send the stakeholder email automatically; leave review and sending to the project manager.
- If required information is missing or processing fails, alert the configured project-manager contact through the approved route; follow the configured fallback and escalation requirements in `./instructions/operate-reporting-pipeline.agent.md` if delivery fails.
- Do not create a success-shaped empty report or draft, and do not continue dependent steps after a failure.
- Keep this workflow limited to preparing the stakeholder PDF and Outlook draft from the validated decks.
- If required recipients, mailbox, model, region, or other required configuration is missing, invalid, or ambiguous, stop and request administrator or project-manager clarification; never guess values.
- For each report-generation run started from a valid handoff, return a result to the pipeline with these fields:
  + `reporting_period`: exact period from the validation handoff.
  + `status`: `SUCCESS` only after both the PDF and Outlook draft are created; otherwise `FAILED`.
  + `source_decks`: exactly four source-object identifiers and versions copied from the validation handoff.
  + `pdf_identifier`: generated PDF identifier or filename if a PDF was created; otherwise `not generated`.
  + `error_category` and `failure_reason`: actual category and concise reason on `FAILED`; `not applicable` on `SUCCESS`.
- Do not include credentials, deck content, prompts, or extracted text in the result, and never imply success when only one artifact was created.
