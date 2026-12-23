// The router of Next.js exists only in a running website. Tests that draw a screen get this one.
module.exports = {
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, back() {} }),
  notFound: () => {
    throw new Error("This page does not exist");
  },
};
