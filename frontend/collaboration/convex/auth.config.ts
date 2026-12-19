const bridgeIssuer = (process.env.COLLAB_BRIDGE_JWT_ISSUER || "").trim();
const bridgeJwks = (process.env.COLLAB_BRIDGE_JWKS_DATA_URI || "").trim();

export default {
  providers: [
    {
      domain: "https://steady-lionfish-6323.clerk.accounts.dev",
      applicationID: "convex",
    },
    ...(bridgeIssuer && bridgeJwks
      ? [
          {
            type: "customJwt" as const,
            issuer: bridgeIssuer,
            applicationID: "connectvee-collab-iframe",
            jwks: bridgeJwks,
            algorithm: "RS256" as const,
          },
        ]
      : []),
  ],
};
