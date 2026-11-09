/**
 * Masking helpers so connection details can be logged without leaking
 * credentials. Only the host is ever shown, and only partially.
 */

/** Hosts portion of a Mongo URI, with credentials stripped. */
export function hostsFromUri(uri) {
  if (!uri) return [];
  const m = uri.match(/^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/i);
  if (!m) return [];
  return m[1].split(',').map((h) => h.trim()).filter(Boolean);
}

/**
 * Mask a single host: keep the first label and the provider domain,
 * hide the middle. "cluster0.ab12cd.mongodb.net" -> "cluster0.*****.mongodb.net"
 */
export function maskHost(host) {
  if (!host) return 'unknown-host';
  const [name, port] = host.split(':');
  const labels = name.split('.');
  let masked;
  if (labels.length >= 4) {
    masked = [labels[0], '*****', ...labels.slice(-2)].join('.');
  } else if (labels.length === 3) {
    masked = [labels[0], '*****', labels[2]].join('.');
  } else {
    masked = name; // localhost, single-label hosts, etc.
  }
  return port ? `${masked}:${port}` : masked;
}

/** Masked description of the cluster for logs/health: never includes user or password. */
export function describeCluster(uri) {
  const hosts = hostsFromUri(uri);
  if (!hosts.length) return 'unknown-host';
  const first = maskHost(hosts[0]);
  return hosts.length > 1 ? `${first} (+${hosts.length - 1} more)` : first;
}

/** Remove any credentials that might appear inside an error message. */
export function scrubSecrets(text) {
  if (!text) return text;
  return String(text).replace(/(mongodb(?:\+srv)?:\/\/)[^@\s/]+@/gi, '$1***:***@');
}
