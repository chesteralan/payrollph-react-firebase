import { usePermissions } from "@/hooks/usePermissions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatusIcon } from "./StatusIcon";
import {
  Activity,
  AlertTriangle,
  CheckCircle,
  Clock,
  Database,
  HardDrive,
  RefreshCw,
  Server,
  Users,
} from "lucide-react";
import { useHealthCheck } from "./useHealthCheck";

export function HealthCheckPage() {
  const { canView } = usePermissions();
  const {
    loading,
    lastChecked,
    results,
    collectionHealth,
    storageHealth,
    authHealth,
    overallScore,
    runHealthCheck,
  } = useHealthCheck();

  if (!canView("system", "database"))
    return <div className="text-center py-12 text-gray-500">Access denied</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Activity className="w-7 h-7 text-gray-700" />
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              System Health Check
            </h1>
            {lastChecked && (
              <p className="text-sm text-gray-500">
                Last checked: {lastChecked.toLocaleTimeString()}
              </p>
            )}
          </div>
        </div>
        <Button onClick={runHealthCheck} disabled={loading}>
          <RefreshCw
            className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`}
          />
          {loading ? "Checking..." : "Run Health Check"}
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-gray-900">
                  {overallScore.passCount +
                    overallScore.failCount +
                    overallScore.warningCount}
                </div>
                <div className="text-sm text-gray-500">Total Checks</div>
              </div>
              <StatusIcon status={overallScore.status} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-500" />
              <div>
                <div className="text-2xl font-bold text-green-600">
                  {overallScore.passCount}
                </div>
                <div className="text-sm text-gray-500">Passed</div>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-yellow-500" />
              <div>
                <div className="text-2xl font-bold text-yellow-600">
                  {overallScore.warningCount}
                </div>
                <div className="text-sm text-gray-500">Warnings</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="w-5 h-5" />
            Overall Health: <StatusIcon status={overallScore.status} />
            <span
              className={`text-sm font-medium ${
                overallScore.status === "good"
                  ? "text-green-600"
                  : overallScore.status === "warning"
                    ? "text-yellow-600"
                    : "text-red-600"
              }`}
            >
              {overallScore.status === "good"
                ? "Good"
                : overallScore.status === "warning"
                  ? "Needs Attention"
                  : "Critical"}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {results.map((result, index) => (
              <div
                key={index}
                className="flex items-start gap-3 p-3 border border-gray-100 rounded-md"
              >
                <StatusIcon status={result.status} />
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm">{result.name}</span>
                    {result.responseTime && (
                      <span className="text-xs text-gray-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {result.responseTime}ms
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-gray-600">{result.message}</p>
                  {result.details && (
                    <p className="text-xs text-gray-400 mt-1">
                      {result.details}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="w-5 h-5" />
              Collection Health
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {collectionHealth.map((col) => (
                <div
                  key={col.name}
                  className="flex items-center justify-between p-2 border border-gray-100 rounded"
                >
                  <span className="text-sm font-mono">{col.name}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-600">{col.count}</span>
                    <StatusIcon status={col.status} />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <HardDrive className="w-5 h-5" />
              Storage & Auth Health
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <h4 className="text-sm font-medium mb-2">Firebase Storage</h4>
              <div className="flex items-center gap-2">
                <StatusIcon
                  status={storageHealth.accessible ? "pass" : "fail"}
                />
                <span className="text-sm">
                  {storageHealth.accessible
                    ? `${storageHealth.fileCount} files (${(storageHealth.totalSize / 1024 / 1024).toFixed(2)} MB)`
                    : "Not accessible"}
                </span>
              </div>
              {storageHealth.error && (
                <p className="text-xs text-red-500 mt-1">
                  {storageHealth.error}
                </p>
              )}
            </div>
            <div>
              <h4 className="text-sm font-medium mb-2">Authentication</h4>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-gray-500" />
                <span className="text-sm">
                  {authHealth.userCount} registered user
                  {authHealth.userCount !== 1 ? "s" : ""}
                </span>
              </div>
              {authHealth.error && (
                <p className="text-xs text-red-500 mt-1">{authHealth.error}</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
