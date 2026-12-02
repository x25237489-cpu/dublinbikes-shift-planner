param(
    [string]$Destination = (Join-Path $PSScriptRoot '..\data\raw\dublinbikes_2025')
)

$ErrorActionPreference = 'Stop'
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Net.Http
$packageId = '33ec9fe2-4957-4e9a-ab55-c5e917c7a9ab'
$catalogUrl = "https://data.smartdublin.ie/api/3/action/package_show?id=$packageId"
$catalog = Invoke-RestMethod -Uri $catalogUrl
if (-not $catalog.success) { throw 'Smart Dublin catalog request failed.' }

$resources = @($catalog.result.resources | Where-Object {
    $_.name -match 'Dublin Bikes Historical Station Data (January|February|March|April|May|June|July|August|September|October|November|December) 2025' -and $_.format -eq 'CSV'
} | Sort-Object { [datetime]::ParseExact(($_.name -replace '^.*Data ', ''), 'MMMM yyyy', [cultureinfo]::InvariantCulture) })
if ($resources.Count -ne 12) { throw "Expected 12 monthly CSV resources, found $($resources.Count)." }

$destinationPath = [System.IO.Path]::GetFullPath($Destination)
New-Item -ItemType Directory -Force -Path $destinationPath | Out-Null
$client = [System.Net.Http.HttpClient]::new()
$client.Timeout = [TimeSpan]::FromMinutes(15)
$manifest = @()

try {
    foreach ($resource in $resources) {
        $month = [datetime]::ParseExact(($resource.name -replace '^.*Data ', ''), 'MMMM yyyy', [cultureinfo]::InvariantCulture)
        $filename = 'dublin-bikes_station_status_{0}.csv' -f $month.ToString('MMyyyy')
        $target = Join-Path $destinationPath $filename
        $expectedBytes = [int64]$resource.size
        $existing = Test-Path -LiteralPath $target

        if ($existing -and (Get-Item -LiteralPath $target).Length -eq $expectedBytes) {
            Write-Output "Verified existing file: $filename"
        } else {
            $part = "$target.part"
            Write-Output "Downloading $filename ($expectedBytes bytes)"
            $response = $client.GetAsync($resource.url, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
            $response.EnsureSuccessStatusCode() | Out-Null
            try {
                $sourceStream = $response.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
                $targetStream = [System.IO.File]::Open($part, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
                try { $sourceStream.CopyTo($targetStream) }
                finally { $targetStream.Dispose(); $sourceStream.Dispose() }
            } finally { $response.Dispose() }

            $actualBytes = (Get-Item -LiteralPath $part).Length
            if ($actualBytes -ne $expectedBytes) { throw "Size mismatch for ${filename}: $actualBytes versus $expectedBytes." }
            Move-Item -LiteralPath $part -Destination $target -Force
        }

        $file = Get-Item -LiteralPath $target
        $hash = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant()
        $manifest += [pscustomobject]@{
            month = $month.ToString('yyyy-MM')
            resource_id = $resource.id
            filename = $filename
            source_url = $resource.url
            catalog_size_bytes = $expectedBytes
            downloaded_size_bytes = $file.Length
            sha256 = $hash
            checked_utc = [datetime]::UtcNow.ToString('o')
        }
        Write-Output "Saved $filename ($($file.Length) bytes)"
    }
} finally { $client.Dispose() }

$manifestPath = Join-Path $destinationPath 'download_manifest.json'
$manifest | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $manifestPath -Encoding UTF8
Write-Output "Manifest: $manifestPath"
