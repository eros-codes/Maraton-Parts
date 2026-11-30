// Where a customer stands as a partner (wholesale buyer). They ask from
// their account; an admin approves, rejects, or takes it back.
export enum PartnerStatus {
  None = 'none',
  Pending = 'pending',
  Approved = 'approved',
  Rejected = 'rejected',
}
