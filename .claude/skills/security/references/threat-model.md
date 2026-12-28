# Threat model (stage 2)

Short and specific to the feature. A page, not a document set.

1. **Assets**: what is worth protecting here (data, money, accounts,
   availability, reputation).
2. **Entry points**: every way data or requests enter the feature (API
   endpoints, forms, files, queues, webhooks, admin tools, CLI).
3. **Trust boundaries**: where data crosses from less trusted to more
   trusted (browser to server, service to service, tenant to tenant, user
   to admin).
4. **Threats**: for each entry point and boundary, walk STRIDE:
   - Spoofing (pretending to be someone else)
   - Tampering (changing data or code)
   - Repudiation (denying an action without evidence)
   - Information disclosure (exposing data)
   - Denial of service (exhausting resources)
   - Elevation of privilege (doing more than allowed)
   Keep only threats that realistically apply.
5. **Mitigations**: for each threat, the control, and the acceptance
   criterion or task that implements and tests it.
6. **Residual risk**: what is accepted, and who accepted it.

Record it in the threat-model table in `brief.md` part 2.
