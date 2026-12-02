interface Stoppable {
  stop(): Promise<unknown>;
}

/** Track resources owned by this run, including attempts that never returned a container handle. */
export function createStackResources() {
  const containers: { name: string; stop: () => Promise<unknown> }[] = [];
  let network: Stoppable | undefined;

  async function startNetwork<Network extends Stoppable>(start: () => Promise<Network>): Promise<Network> {
    const started = await start();
    network = started;
    return started;
  }

  async function startContainer<Container extends Stoppable>(
    name: string,
    start: () => Promise<Container>,
    removeFailedStart: () => Promise<unknown>,
  ): Promise<Container> {
    const resource = { name, stop: removeFailedStart };
    containers.push(resource);
    const container = await start();
    resource.stop = () => container.stop();

    return container;
  }

  /** Read the owned resources after outstanding starts settle, so each attempt has the right cleanup. */
  function getOwnedResources() {
    return { containers, network };
  }

  return { startNetwork, startContainer, getOwnedResources };
}
