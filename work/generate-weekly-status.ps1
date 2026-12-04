$ErrorActionPreference = 'Stop'

$Repository = 'C:\workspace\hello-genai\work\module03-task'
$ReportPath = 'C:\workspace\hello-genai\work\weekly-status-report.md'
$Git = 'C:\Program Files\Git\cmd\git.exe'
$ReadmePath = Join-Path $Repository 'README.md'

function Invoke-GitText {
    param([string[]]$GitArgs)

    $result = & $Git -C $Repository @GitArgs 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "Git command failed: git $($GitArgs -join ' ')`n$($result -join "`n")"
    }

    return ($result | Out-String).Trim()
}

$periodStart = (Get-Date).AddDays(-7)
$since = $periodStart.ToString('yyyy-MM-ddTHH:mm:sszzz')
$commitSubjects = Invoke-GitText -GitArgs @('log', "--since=$since", '--format=%s')
$commits = Invoke-GitText -GitArgs @('log', "--since=$since", '--oneline', '--stat')
$branch = Invoke-GitText -GitArgs @('rev-parse', '--abbrev-ref', 'HEAD')
$status = Invoke-GitText -GitArgs @('status', '--short')
$projectTitle = (Get-Content -LiteralPath $ReadmePath | Where-Object { $_ -match '^# ' } | Select-Object -First 1) -replace '^#\s*', ''

$commitCount = 0
if ([string]::IsNullOrWhiteSpace($commitSubjects)) {
    $commits = 'No commits were recorded in the past 7 days.'
    $completedWork = 'No completed work was recorded in Git during this period.'
} else {
    $subjectLines = @($commitSubjects -split "`r?`n")
    $commitCount = $subjectLines.Count
    $completedWork = ($subjectLines | ForEach-Object { "- $_" }) -join "`n"
}
if ([string]::IsNullOrWhiteSpace($commits)) {
    $commits = 'No commits in the past 7 days.'
}
if ([string]::IsNullOrWhiteSpace($status)) {
    $status = 'clean'
}

$generatedAt = Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz'
$periodStartText = $periodStart.ToString('yyyy-MM-dd HH:mm:ss zzz')
$fence = '```'
$workingTreeSummary = if ($status -eq 'clean') { 'working tree is clean' } else { 'there are pending working-tree changes' }
$commitWord = if ($commitCount -eq 1) { 'commit' } else { 'commits' }
$summary = if ($commitCount -eq 0) {
    "${projectTitle}: no commits were recorded in the past 7 days; the $workingTreeSummary."
} else {
    "${projectTitle}: $commitCount $commitWord recorded in the past 7 days; the $workingTreeSummary."
}
$report = @"
# Weekly Stakeholder Status Report

- Project: $projectTitle
- Reporting period: $periodStartText to $generatedAt
- Branch: ``$branch``
- Sources: Git history, working-tree status, and project README

## Summary
$summary

## Completed Work
$completedWork

## Git Activity
${fence}text
$commits
$fence

## Working Tree Status
${fence}text
$status
$fence
"@

Set-Content -LiteralPath $ReportPath -Value $report -Encoding UTF8
