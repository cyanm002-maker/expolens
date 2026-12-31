export interface SessionUser {
  name: string;
  email: string;
  role: string;
}

export function getUserInitials(user: SessionUser | null): string {
  if (!user?.name) return "GO";
  const parts = user.name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function exportTargetDossier(target: any, mission: string, quarter: string, trialPeriod: number) {
  const payload = {
    generatedAt: new Date().toISOString(),
    source: "ExoLens Demonstration Dataset (Not live MAST data)",
    target: target.name,
    catalogId: target.catalogId,
    mission,
    quarter,
    classification: {
      label: target.classification,
      confidencePercent: target.confidence,
      ebProbabilityPercent: target.ebProb,
      otherProbabilityPercent: target.otherProb,
    },
    parameters: {
      orbitalPeriodDays: target.period,
      trialPeriodDays: trialPeriod,
      transitDepthPpm: target.depthPpm,
      transitDurationHours: target.durationHours,
      estimatedRadiusEarth: target.radiusEarth,
      equilibriumTempK: target.eqTempK,
    },
    transitGeometry: target.transitGeometry,
    gaiaDr3: target.gaiaDr3,
    flares: target.flares,
    vettingChecks: target.vetting,
    stellarContext: target.stellar,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${target.id}-dossier.json`;
  link.click();
  URL.revokeObjectURL(url);
  return `${target.id}-dossier.json`;
}

export function buildCopilotReply(target: any, question: string): string {
  const q = question.toLowerCase();
  if (q.includes("flare") || q.includes("activity")) {
    const flares = target.flares || [];
    if (flares.length === 0) {
      return `${target.name} has 0 cataloged flare events in the current window.`;
    }
    const f0 = flares[0];
    return `${target.name} has ${flares.length} flagged flare event(s) in the current window. Peak event: ${f0.id} (+${f0.amplitudePpm} ppm, ${f0.durationMin} min, ${f0.energyErg} erg). Open Flare Detection to inspect detrended vs raw photometry.`;
  }
  if (q.includes("gaia") || q.includes("ruwe") || q.includes("blend")) {
    return `Gaia DR3 ${target.gaiaDr3.sourceId}: RUWE = ${target.gaiaDr3.ruwe}, parallax = ${target.gaiaDr3.parallaxMas} mas, crowding = ${target.gaiaDr3.crowding}. ${target.gaiaDr3.note}`;
  }
  if (q.includes("period") || q.includes("orbit")) {
    return `${target.name} yields a best BLS period of ${target.period} ± ${target.periodErr} d with duration ${target.durationHours} ± ${target.durationErr} h. Adjust the Trial Orbital Period control in Stellar Analysis to test whether the folded transit smears out.`;
  }
  if (q.includes("false positive") || q.includes("binary") || q.includes("vet")) {
    const failed = target.vetting.filter((v: any) => v.status !== "pass").length;
    return `${target.name} is classified as "${target.classification}" (${target.confidence}% confidence, EB ${target.ebProb}%, Other ${target.otherProb}%). ${
      failed === 0
        ? "All 6 automated vetting checks pass."
        : `${failed} vetting check(s) need attention — see Vetting Checks.`
    }`;
  }
  if (q.includes("habit") || q.includes("temp") || q.includes("star")) {
    return `${target.name} orbits a ${target.stellar.spectralType} host (Teff ${target.stellar.teffK} K, R★ ${target.stellar.radiusSolar} R☉) at ${target.stellar.semiMajorAu} AU. Equilibrium temperature: ${target.eqTempK.toLocaleString()} ± ${target.eqTempErr} K (HZ: ${target.stellar.hzInnerAu}–${target.stellar.hzOuterAu} AU).`;
  }
  return `${target.name} (${target.catalogId}): ${target.summary} Period ${target.period} d, Depth ${target.depthPpm} ppm, Radius ${target.radiusEarth} R⊕, SNR ${target.snr}. (Simulated demo telemetry.)`;
}
