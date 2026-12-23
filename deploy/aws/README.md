# The system on one AWS machine

**Never applied.** No AWS account was used to write this: nothing here has created a resource. The
owner decided on 2026-12-22 not to host the system; this folder says how it would be done and what it
would cost.

## What Terraform creates

| Resource | What for | File |
|---|---|---|
| a network with one public subnet | the machine's way out | `network.tf` |
| a security group with **no inbound rule** | nothing on the internet can open a connection to the machine | `network.tf` |
| two image repositories (ECR) | the service and the fake provider | `registry.tf` |
| a role | the machine may open the session tunnel, read two secrets and pull the two images | `permissions.tf` |
| one `t4g.small` (ARM, 2 GB), 30 GB encrypted disk | PostgreSQL, Kafka, the fake provider and the service as containers | `machine.tf`, `compose.yaml`, `boot.sh.tftpl` |

## What was checked, and what was not

Checked, with no account: `terraform fmt -check`, `validate` and `test` (the AWS provider is
simulated) and `check.sh` (inbound rules, the role, the published port, `sh -n` on the start scripts),
which CI repeats; `compose.yaml` started on a developer computer and charges went through.

**Not checked:** `terraform plan` and `apply` against AWS; the start script on Amazon Linux; building
and running the images for ARM; the session tunnel.

Every command below that starts with `terraform` runs in this folder, `deploy/aws`.

```bash
terraform init -backend=false
terraform validate
terraform test
sh check.sh
```

## If it is ever applied

Needs an AWS account, the AWS CLI with its Session Manager plugin, Terraform 1.17 and Docker.

**1. Create the two secrets** (once). Letters and digits only; the operator key has at least 32.

```bash
aws ssm put-parameter --region us-east-1 --type SecureString --name /charge-service/db-password --value "$(openssl rand -hex 24)"
aws ssm put-parameter --region us-east-1 --type SecureString --name /charge-service/operator-api-key --value "$(openssl rand -hex 32)"
```

The database takes its password the first time it starts; changing the parameter later does not
change it.

**2. Create the resources.** Read the plan before answering `yes`.

```bash
terraform init
terraform apply
```

The state is a local file (`terraform.tfstate`, ignored by git): losing it leaves resources that
Terraform no longer knows about.

**3. Push the two images**, built for ARM. From the root of the repository, with `$SERVICE` and
`$PROVIDER` set to the two addresses of `terraform output repositories`. Building ARM images on an
x86 computer needs Docker's `buildx` with emulation.

```bash
./mvnw -q -DskipTests package
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin "${SERVICE%%/*}"
docker buildx build --platform linux/arm64 -f deploy/docker/service.Dockerfile -t "$SERVICE:latest" --push service/target
docker buildx build --platform linux/arm64 -f deploy/docker/provider.Dockerfile -t "$PROVIDER:latest" --push provider/target
```

The machine tries again every minute until both are there. The same retry covers a download that
failed on its first start. Go back to `deploy/aws` for the next steps.

The names `charge-service` and `us-east-1` in these commands are the defaults of `variables.tf`; the
two repositories keep their names whatever `name` is.

**4. Add a client.** The `local` profile is off, so there is no key yet. Open a shell on the machine
(`aws ssm start-session --region us-east-1 --target <instance_id>`) and run, keeping the key printed:

```bash
cd /opt/charge
key=$(openssl rand -hex 32); echo "$key"
sudo docker compose exec postgres psql -U charges -d charges -c "insert into api_client (id, name, api_key_hash) values (gen_random_uuid(), 'first', encode(sha256(convert_to('$key', 'UTF8')), 'hex'))"
```

**5. Call it.** `terraform output -raw tunnel` prints the command that puts the API on
`localhost:8080` of your computer; the routes and examples are those of the root `README.md`.

**When something does not start:** on the machine, `sudo journalctl -u charge` and
`/var/log/cloud-init-output.log`.

**New images:** push them and run `sudo systemctl start charge`. A change to `compose.yaml` or
`boot.sh.tftpl` reaches only a new machine: a plain `apply` ignores it, on purpose, and
`terraform apply -replace=aws_instance.machine` makes the new one, which **erases the data**.

**Remove everything**, which also erases the data and the images; the two secrets are deleted by hand:

```bash
terraform destroy
aws ssm delete-parameters --region us-east-1 --names /charge-service/db-password /charge-service/operator-api-key
```

## What it would cost

Per month of 730 hours, on demand, in US dollars, before taxes. Prices read on **2026-12-22**.

| Item | Unit price, N. Virginia | `t4g.small` (default) | `t4g.medium` | Source |
|---|---|---|---|---|
| the machine | 0.0168 / h (small), 0.0336 / h (medium) | 12.26 | 24.53 | [EC2 price file][ec2] |
| its public IPv4 address | 0.005 / h | 3.65 | 3.65 | [VPC pricing][vpc] |
| 30 GB gp3 disk | 0.08 / GB-month | 2.40 | 2.40 | [EBS price file][ebs] |
| images stored, counted as 1 GB | 0.10 / GB-month | 0.10 | 0.10 | [ECR price file][ecr] |
| data sent to the internet | first 100 GB free, then 0.09 / GB | 0 | 0 | [EC2 pricing][ec2page], [transfer price file][dt] |
| two secrets, standard parameters | no charge | 0 | 0 | [Systems Manager pricing][ssm] |
| session tunnel to an EC2 machine | no charge | 0 | 0 | [Systems Manager pricing][ssm] |
| **total** | | **18.41** | **30.68** | |

In São Paulo the machine is 0.0268 or 0.0536 an hour ([EC2 price file][ec2sp]) and the disk 0.152 a
GB-month ([EBS price file][ebs]): about **28** (small) or **47** (medium), with the other rows as above
(image storage was read for N. Virginia only).

The network, the role and the security group were not looked up as priced items. A new AWS account
gets credits (up to 200 dollars, six months) that would cover this; see
[the free tier](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier.html).

A stopped machine does not bill its hours, but its disk and images still cost.

[ec2]: https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current/ec2-ondemand-without-sec-sel/US%20East%20(N.%20Virginia)/Linux/index.json
[ec2sp]: https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current/ec2-ondemand-without-sec-sel/South%20America%20(Sao%20Paulo)/Linux/index.json
[ec2page]: https://aws.amazon.com/ec2/pricing/on-demand/
[vpc]: https://aws.amazon.com/vpc/pricing/
[ebs]: https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current/ebs.json
[ecr]: https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECR/current/us-east-1/index.json
[dt]: https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/us-east-1/index.json
[ssm]: https://aws.amazon.com/systems-manager/pricing/

## What this is not

- **Not for real money or real users.** One machine: if it stops, everything stops; no backup, and the
  data goes with the disk.
- **No public address for the API.** Publishing it needs a usage limit and TLS first, and the service
  has neither.
- **No Prometheus, Tempo or Grafana**; the numbers are at `localhost:8080/actuator/prometheus` through
  the tunnel.
- **2 GB is tight.** The four containers used about 670 MiB after a few dozen charges on a developer computer. A `t4g.small`
  in standard credit mode gets no launch credits: it starts at its baseline (20% of each processor), so
  the first start is slow, and goes back to it when the credits it earned run out
  ([AWS](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/burstable-credits-baseline-concepts.html)):
  the load results of `docs/load/results.md` say nothing about this machine.
- The proof that several copies lose and pay nothing twice is from the local cluster, not from here.
