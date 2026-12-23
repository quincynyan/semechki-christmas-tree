$ErrorActionPreference = "Stop"

$container = "supabase_db_semechki-christmas-tree"
$author = "collision-$([guid]::NewGuid().ToString('N').Substring(0, 20))"
$message = "local concurrency fixture"
$jobs = @()

function Invoke-LocalSql([string]$sql) {
	$output = & docker exec $container psql -U postgres -d postgres `
		-v ON_ERROR_STOP=1 -Atc $sql 2>&1
	if ($LASTEXITCODE -ne 0) {
		throw "Local SQL command failed: $output"
	}
	return [string]::Join("`n", @($output))
}

$candidateQuery = @'
WITH candidates AS (
	SELECT x::double precision AS x, y::double precision AS y
	FROM pg_catalog.generate_series(0.15, 0.85, 0.01) AS xs(x)
	CROSS JOIN pg_catalog.generate_series(0.10, 0.90, 0.01) AS ys(y)
	WHERE
		x >= 0.5 - (0.10 + ((y - 0.08) / 0.83) * 0.39)
		AND x <= 0.5 + (0.10 + ((y - 0.08) / 0.83) * 0.39)
		AND NOT EXISTS (
			SELECT 1
			FROM public.ornaments AS existing
			WHERE
				((x - existing.position_x) * 256)
					* ((x - existing.position_x) * 256)
				+ ((y - existing.position_y) * 384)
					* ((y - existing.position_y) * 384)
				< 812.25
		)
)
SELECT x::text || ',' || y::text
FROM candidates
ORDER BY y, x
LIMIT 1;
'@

try {
	$coordinates = (Invoke-LocalSql $candidateQuery).Trim()
	if (-not $coordinates) {
		throw "No unoccupied local test position is available."
	}
	$positionX, $positionY = $coordinates.Split(",")

	$firstSql = @"
BEGIN;
SELECT pg_catalog.pg_advisory_xact_lock(20261223, 1);
SELECT pg_catalog.pg_sleep(2);
SELECT public.submit_wish(
	'$author', '$message', 0, 0, $positionX, $positionY
);
COMMIT;
"@
	$secondSql = @"
SELECT public.submit_wish(
	'$author', '$message', 1, 0, $positionX, $positionY
);
"@

	$firstJob = Start-Job -ArgumentList $container, $firstSql -ScriptBlock {
		param($DatabaseContainer, $Sql)
		$result = & docker exec $DatabaseContainer psql -U postgres `
			-d postgres -v ON_ERROR_STOP=1 -Atc $Sql 2>&1
		$exitCode = $LASTEXITCODE
		$result | ForEach-Object { "$_" }
		"__EXIT_CODE:$exitCode"
	}
	$jobs += $firstJob

	Start-Sleep -Milliseconds 250

	$secondJob = Start-Job -ArgumentList $container, $secondSql -ScriptBlock {
		param($DatabaseContainer, $Sql)
		$result = & docker exec $DatabaseContainer psql -U postgres `
			-d postgres -v ON_ERROR_STOP=1 -Atc $Sql 2>&1
		$exitCode = $LASTEXITCODE
		$result | ForEach-Object { "$_" }
		"__EXIT_CODE:$exitCode"
	}
	$jobs += $secondJob

	$lockWaitObserved = $false
	for ($attempt = 0; $attempt -lt 20; $attempt++) {
		$waiting = Invoke-LocalSql @'
SELECT count(*)
FROM pg_catalog.pg_stat_activity
WHERE wait_event_type = 'Lock'
	AND pg_catalog.lower(wait_event) LIKE '%advisory%'
	AND query ILIKE '%submit_wish%';
'@
		if ([int]$waiting.Trim() -gt 0) {
			$lockWaitObserved = $true
			break
		}
		Start-Sleep -Milliseconds 100
	}

	if (-not $lockWaitObserved) {
		throw "The second submission did not wait on the advisory lock."
	}

	Wait-Job -Job $jobs | Out-Null
	$firstOutput = (Receive-Job -Job $firstJob | Out-String)
	$secondOutput = (Receive-Job -Job $secondJob | Out-String)
	$firstExit = [regex]::Match($firstOutput, "__EXIT_CODE:(\d+)").Groups[1].Value
	$secondExit = [regex]::Match($secondOutput, "__EXIT_CODE:(\d+)").Groups[1].Value
	$successCount = @(
		@($firstExit, $secondExit) | Where-Object { $_ -eq "0" }
	).Count
	$collisionCount = @(
		@($firstOutput, $secondOutput) |
			Where-Object { $_ -match "too close to another bauble" }
	).Count

	if ($successCount -ne 1 -or $collisionCount -ne 1) {
		throw "Expected one accepted submission and one collision rejection."
	}

	Write-Output "PASS: concurrent overlapping local submissions were serialized."
}
finally {
	if ($jobs.Count -gt 0) {
		$jobs | Stop-Job -ErrorAction SilentlyContinue
		$jobs | Remove-Job -Force -ErrorAction SilentlyContinue
	}

	$cleanup = "DELETE FROM public.ornaments WHERE author = '$author' AND message = '$message';"
	Invoke-LocalSql $cleanup | Out-Null
}
