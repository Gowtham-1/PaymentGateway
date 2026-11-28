export const config = {
    backendUrl: 'https://gowthams-macbook-air.tail24af70.ts.net',
    gatewayUrl: 'https://gowthams-macbook-air.tail24af70.ts.net:8443',
    cloudflareUrl: 'https://gowthams-macbook-air.tail24af70.ts.net:8443',
    pimlicoApiKey: 'pim_dVrBQtejohV1hpXb2afF9t',
    get pimlicoUrl() { return `https://api.pimlico.io/v2/hoodi-testnet/rpc?apikey=${this.pimlicoApiKey}`; }
};
