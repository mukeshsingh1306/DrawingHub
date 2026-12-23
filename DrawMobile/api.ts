export interface HealthResponse {
  status: 'healthy' | 'degraded' | 'unconfigured';
  database: string;
  sqlErrorNumber?: number | null;
}

const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:7071/api';

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch(`${apiUrl}/health`, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`DrawApi returned ${response.status}`);
  }

  return response.json() as Promise<HealthResponse>;
}
