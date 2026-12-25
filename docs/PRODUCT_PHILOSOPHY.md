# Human-OS — Your Brain. Your Rules. Your AI.

## The promise

**Your dreams deserve an intelligent execution partner.**

Human-OS is a personal operating system built around an evolving AI agent. Its purpose is to help a person understand their own world, connect the dots, explore possibilities, and turn ambitions into practical action.

The default agent identity is **Nova**. The person should be able to rename it, personalize its behavior, select its model intelligence where supported, and decide which tools and channels it may use.

**Always living. Always learning. Always yours.** This is the product aspiration: a persistent companion experience that remains available when enabled, learns from user-approved context, and stays under the person's control.

> **Your AI lives in your palm. If it ever stops following your heart, you can shut that brain down—instantly.**
>
> The person remains in charge. The emergency stop must halt agent activity; it is separate from deleting memories or account data.

## A newborn learning your world

The product analogy is a newborn entering a new world. At first, the agent does not know your routines, relationships, interests, ambitions, projects, or dreams. Through conversations and information you explicitly choose to share, it can gradually build a useful understanding of what matters to you.

The intended learning loop:

1. **Experience:** Interact through chat, voice, supported channels, and user-approved workflows.
2. **Understand:** Identify potentially useful facts, events, preferences, goals, and relationships.
3. **Connect:** Link relevant pieces of context across domains and time.
4. **Recall:** Retrieve connected context to make future assistance more relevant.
5. **Help you progress:** Turn goals into plans, milestones, reminders, learning paths, and next actions.
6. **Adapt with you:** Accept corrections and changes as your life, priorities, and ambitions evolve.

This analogy describes gradual personalization. It does not claim consciousness, emotions, or independent learning outside the system's implemented and authorized processes.

## The Cognitive Memory Engine

Human-OS explores a connected-memory architecture. Rather than treating every remembered item as an isolated note, it aims to represent relationships between facts, events, people, goals, preferences, and interests.

A useful mental model is a layered tree combined with a graph:

- **Layers** organize information into domains and subdomains.
- **Nodes** represent entities, facts, events, goals, and other memory units.
- **Edges** represent meaningful relationships between those nodes.
- **Cross-domain links** reveal potentially useful connections across different parts of a person's life.
- **Retrieval** traverses relevant links and selects context for a particular task.

The Neural Galaxy is the visual exploration interface for this model. It should help the person zoom from a high-level view into individual memories, understand why two things are connected, and inspect, correct, or remove information.

The long-term aim is not to remember everything indiscriminately. It is to retain useful, permissioned context with provenance, correction, and deletion controls. Performance claims must be supported by reproducible benchmarks.

## Your brain, in your palms

Human-OS is intended to let people choose and configure the model intelligence that powers their agent. A person's model-provider API key can supply the assistant's reasoning capability—their chosen "brain."

But **the brain is not the authority**. A model key is not a bank mandate, a device permission, or blanket consent. Human-OS must independently enforce identity, scoped permissions, risk checks, and confirmation before consequential actions.

## Beyond the phone: an AI that can inhabit hardware

Human-OS is intended to become a portable personal intelligence layer that can move with the person across compatible devices. The mobile app is the first home and control center, not the only possible form factor.

The long-term vision includes:
- **Dedicated AI companions:** Devices with microphones, speakers, physical controls, and optional displays.
- **Smart displays and desktops:** A visual and voice presence for plans, reminders, context, and conversations.
- **Robotics platforms:** A Nova-powered robot could combine perception, conversation, navigation, and movement through isolated hardware adapters and independent safety controllers.
- **Connected appliances and accessories:** Purpose-built devices such as smart chargers, docks, or other connected accessories could host limited Nova experiences where compute, connectivity, and manufacturer APIs support them.
- **Embedded and edge systems:** Local or hybrid runtimes could support selected functions with lower latency or limited connectivity.

The architectural goal is **one personal agent identity and memory, many compatible embodiments**. A hardware abstraction layer should describe each device's available capabilities and translate typed agent requests into device-specific operations. Nova must never assume every device has the same sensors, outputs, compute, or permissions.

This is a forward-looking compatibility vision, not a claim that Human-OS currently runs on every robot, charger, display, or appliance. Each target requires a supported runtime, hardware integration, security review, and real-device testing. A charger without an exposed compute environment or API cannot become an AI host just by installing an app.

## One agent, across your digital world

The product direction is to make the same personal agent reachable from the Human-OS mobile app and supported messaging channels, including WhatsApp and Telegram where official platform APIs and policies permit.

The intended experience is: connect an account, review the requested permissions, choose what Nova can access, and interact through that channel. It is not technically accurate to promise "any app, anywhere" through installation alone. Each service may require its own integration, account linking, business/API approval, scopes, webhook setup, and ongoing compliance.

The long-term design should keep the agent's identity, memory, and authorization policy consistent across channels, while respecting the limits and privacy controls of each platform.

## Always available, never beyond your control

"Always living" describes the aspiration for a persistent, ready-to-help agent—not an uninterruptible process. Android and iOS impose background execution, battery, notification, and sensor restrictions. The app must show its active state and respect platform requirements.

The person should be able to pause the agent, disable a channel, revoke a permission, or stop all agent activity through an emergency shutdown control.

## Powerful enough to act. Disciplined enough to ask.

The product must distinguish suggestions from actions. Planning can be proactive; consequential execution requires the right authorization.

The design principle is:

**The model may propose. The application must authorize.**

Financial transactions, purchases, sending messages, publishing content, credential changes, destructive operations, and safety-sensitive device actions require explicit, informed authorization and appropriate safeguards.

## Mark Nova DEAD: the emergency kill switch

Human-OS should provide an unmistakable emergency control—**Mark Nova DEAD**—that stops the agent rather than merely hiding the interface.

The intended shutdown behavior is to:
- stop active agent loops and new task execution;
- cancel or safely halt queued and running tool actions where possible;
- disable scheduled and proactive automations;
- suspend connected channel sessions and revoke integration tokens where supported;
- stop sensor and device activity initiated by the app;
- show a clear stopped state and require deliberate user action to reactivate.

This is an engineering requirement, not a claim that the current build already guarantees every shutdown behavior. The implementation must be tested against race conditions, offline states, background workers, and third-party integrations. Marking the agent DEAD should not silently delete user memories or account data; deletion must remain a separate explicit operation.

## The standard we want to earn

A person should be able to answer, at any moment:
- What does my agent know?
- Why did it use this memory?
- Which channels and device capabilities are connected?
- What is it currently doing?
- What can it do without asking?
- How do I stop it immediately?

Human-OS should earn trust through visible control, useful continuity, and verifiable behavior—not through claims of unlimited autonomy.
