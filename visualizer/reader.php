<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

final class CorepanyScanner
{
    private const GITHUB_API_BASE = 'https://github.com';
    private const CACHE_TTL_SECONDS = 3600; // 1 hour
    private string $cacheDir;
    private ?string $githubToken;

    public function __construct(string $cacheDir = __DIR__ . '/cache', ?string $githubToken = null)
    {
        $this->cacheDir = rtrim($cacheDir, '/');
        $this->githubToken = $githubToken ?: getenv('GITHUB_TOKEN') ?: null;

        if (!is_dir($this->cacheDir)) {
            mkdir($this->cacheDir, 0755, true);
        }
    }

    /**
     * Scans a GitHub organization or user account and builds a chronological product/release timeline.
     */
    public function scanEntity(string $entityName, int $maxRepos = 30): array
    {
        $sanitized = preg_replace('/[^a-zA-Z0-9\-_]/', '', trim($entityName));
        if ($sanitized === '') {
            throw new InvalidArgumentException('Invalid organization or company handle provided.');
        }

        $cacheFile = "{$this->cacheDir}/{$sanitized}_{$maxRepos}.json";
        if (file_exists($cacheFile) && (time() - filemtime($cacheFile)) < self::CACHE_TTL_SECONDS) {
            $cached = json_decode((string) file_get_contents($cacheFile), true);
            if (is_array($cached)) {
                $cached['meta']['source'] = 'cache';
                return $cached;
            }
        }

        // 1. Fetch Organization or User Profile
        $profile = $this->fetchGitHubEndpoint("/orgs/{$sanitized}")
            ?? $this->fetchGitHubEndpoint("/users/{$sanitized}");

        if ($profile === null) {
            throw new RuntimeException("Entity '{$sanitized}' not found on GitHub.");
        }

        // 2. Fetch Public Repositories (sorted by creation/push to capture historical evolution)
        $repos = $this->fetchGitHubEndpoint(
            "/users/{$sanitized}/repos?per_page={$maxRepos}&sort=created&direction=asc"
        ) ?? [];

        $timelineNodes = [];

        foreach ($repos as $repo) {
            if (!empty($repo['fork'])) {
                continue; // Focus on original products/projects
            }

            $repoName = $repo['name'];
            $createdAt = strtotime($repo['created_at']);
            $pushedAt = strtotime($repo['pushed_at']);

            // Fetch official releases/tags for this product
            $releases = $this->fetchGitHubEndpoint("/repos/{$sanitized}/{$repoName}/releases?per_page=15") ?? [];
            $releaseHistory = [];

            foreach ($releases as $rel) {
                $releaseHistory[] = [
                    'tag' => $rel['tag_name'],
                    'name' => $rel['name'] ?: $rel['tag_name'],
                    'published_at' => $rel['published_at'],
                    'timestamp' => strtotime($rel['published_at']),
                    'prerelease' => (bool) $rel['prerelease'],
                ];
            }

            // Sort releases chronologically
            usort($releaseHistory, static fn(array $a, array $b): int => $a['timestamp'] <=> $b['timestamp']);

            $timelineNodes[] = [
                'id' => $repo['id'],
                'name' => $repoName,
                'description' => $repo['description'] ?? '',
                'language' => $repo['language'] ?? 'Unknown',
                'stars' => (int) ($repo['stargazers_count'] ?? 0),
                'archived' => (bool) ($repo['archived'] ?? false),
                'created_at' => $repo['created_at'],
                'created_ts' => $createdAt,
                'last_active_ts' => $pushedAt,
                'releases' => $releaseHistory,
                'url' => $repo['html_url'],
            ];
        }

        $payload = [
            'meta' => [
                'scanned_at' => gmdate('c'),
                'source' => 'live_api',
                'node_count' => count($timelineNodes),
            ],
            'entity' => [
                'login' => $profile['login'],
                'name' => $profile['name'] ?? $profile['login'],
                'type' => $profile['type'] ?? 'Organization',
                'avatar_url' => $profile['avatar_url'] ?? '',
                'founded_or_joined' => $profile['created_at'] ?? null,
                'public_repos' => (int) ($profile['public_repos'] ?? count($timelineNodes)),
            ],
            'products' => $timelineNodes,
        ];

        file_put_contents($cacheFile, json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

        return $payload;
    }

    /**
     * Performs an HTTP GET request to the GitHub REST API.
     */
    private function fetchGitHubEndpoint(string $path): ?array
    {
        $url = self::GITHUB_API_BASE . $path;
        $ch = curl_init($url);

        $headers = [
            'User-Agent: Corepany-Scanner/1.0',
            'Accept: application/vnd.github+json',
            'X-GitHub-Api-Version: 2022-11-28',
        ];

        if ($this->githubToken !== null) {
            $headers[] = "Authorization: Bearer {$this->githubToken}";
        }

        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_TIMEOUT => 12,
            CURLOPT_FOLLOWLOCATION => true,
        ]);

        $response = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($response === false || $httpCode >= 400) {
            return null;
        }

        $decoded = json_decode((string) $response, true);
        return is_array($decoded) ? $decoded : null;
    }
}

// --- HTTP Endpoint Entrypoint ---
try {
    $query = $_GET['org'] ?? $_GET['company'] ?? '';
    $limit = isset($_GET['limit']) ? max(1, min(100, (int) $_GET['limit'])) : 25;

    if ($query === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Missing required query parameter: ?org=<github_handle>']);
        exit;
    }

    $scanner = new CorepanyScanner();
    $result = $scanner->scanEntity($query, $limit);

    echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(['error' => $e->getMessage()]);
} catch (Throwable $e) {
    http_response_code(502);
    echo json_encode(['error' => $e->getMessage()]);
}
