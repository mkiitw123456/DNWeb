// Standalone previews can run without the site's Vite plugin.
export const { brandLogo, loadingLogo, walletStar, rewardStar } =
  typeof __DDSTAR_BRAND__ !== "undefined" ? __DDSTAR_BRAND__ : {
    brandLogo: "/ddstar-logo-blue-v2.png",
    loadingLogo: "/ddstar-logo-blue-v2.png",
    walletStar: "/ddstar-reward-star.png",
    rewardStar: "/ddstar-reward-star.png",
  };
